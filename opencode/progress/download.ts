import { createWriteStream } from "node:fs"
import { link, lstat, mkdtemp, realpath, rm } from "node:fs/promises"
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"

type PermissionCheck = (action: string, resources: string[], save?: string[]) => Promise<void>
type DownloadProgress = (received: number, total?: number) => Promise<void>

function isWithin(directory: string, path: string) {
  const fromDirectory = relative(directory, path)
  return !isAbsolute(fromDirectory) && fromDirectory !== ".." && !fromDirectory.startsWith(`..${sep}`)
}

async function resolveDestination(path: string, directory: string, worktree: string, permit: PermissionCheck) {
  const requested = resolve(directory, path)
  const parent = await realpath(dirname(requested))
  const destination = join(parent, basename(requested))
  const paths = [...new Set([requested, destination])]
  const external = paths.filter((target) =>
    !isWithin(directory, target) && (worktree === "/" || !isWithin(worktree, target)),
  )
  if (external.length > 0) {
    await permit("external_directory", [...new Set(external.map((target) => join(dirname(target), "*")))])
  }
  await permit("edit", paths.map((target) => isWithin(directory, target) ? relative(directory, target) : target))

  try {
    await lstat(destination)
    throw new Error(`Destination already exists: ${destination}`)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
  }
  return destination
}

async function fetchDownload(input: string, signal: AbortSignal, permit: PermissionCheck) {
  let url = new URL(input)
  for (let redirects = 0; redirects <= 5; redirects++) {
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
      throw new Error("Download requires an HTTP or HTTPS URL without embedded credentials.")
    }
    url.hash = ""
    await permit("webfetch", [url.href], [`${url.origin}/*`])
    const response = await fetch(url, {
      headers: { "Accept-Encoding": "identity" },
      redirect: "manual",
      signal,
    })
    const location = response.headers.get("location")
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel()
      url = new URL(location, url)
      continue
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      throw new Error(`Download failed: HTTP ${response.status} ${response.statusText}`.trim())
    }
    return { headers: response.headers, body: response.body }
  }
  throw new Error("Download exceeded five redirects.")
}

export async function download(
  input: { url: string; path: string },
  options: {
    directory: string
    worktree: string
    permit: PermissionCheck
    signal: AbortSignal
    progress: (label: string, received: number, total?: number) => Promise<void>
  },
) {
  const { directory, worktree, permit, signal } = options
  const destination = await resolveDestination(input.path, directory, worktree, permit)
  const progress: DownloadProgress = (received, total) =>
    options.progress(`Downloading ${basename(destination)}`, received, total)
  const temporaryDirectory = await mkdtemp(join(dirname(destination), ".opencode-download-"))
  const temporaryFile = join(temporaryDirectory, "download")

  try {
    await progress(0)
    const response = await fetchDownload(input.url, signal, permit)
    const length = Number(response.headers.get("content-length"))
    const encoding = response.headers.get("content-encoding")
    const total = (!encoding || encoding === "identity") && Number.isSafeInteger(length) && length > 0
      ? length
      : undefined
    const body = Readable.fromWeb(response.body)
    let received = 0
    let lastUpdate = 0

    async function* chunks() {
      for await (const chunk of body) {
        yield chunk
        received += chunk.length
        const now = Date.now()
        if (now - lastUpdate >= 250) {
          await progress(received, total)
          lastUpdate = now
        }
      }
    }

    await pipeline(chunks(), createWriteStream(temporaryFile, { flags: "wx", mode: 0o600 }), { signal })
    signal.throwIfAborted()
    // Publish atomically without replacing a file that appeared during the transfer.
    await link(temporaryFile, destination)
    return { destination, received }
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}
