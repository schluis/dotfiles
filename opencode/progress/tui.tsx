import { Plugin } from "@opencode/plugin/tui"
import { createSignal, For } from "solid-js"

type Progress = {
  kind: "download" | "steps"
  label: string
  completed: number
  total?: number
}

type Row = Progress & { key: string; sessionID: string }

function isProgress(value: unknown): value is Progress {
  if (!value || typeof value !== "object") return false
  const row = value as Partial<Progress>
  return (row.kind === "download" || row.kind === "steps")
    && typeof row.label === "string"
    && typeof row.completed === "number" && Number.isFinite(row.completed) && row.completed >= 0
    && (row.total === undefined || Number.isFinite(row.total) && row.total > 0)
}

function bytes(value: number) {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"]
  const unit = value < 1024 ? 0 : Math.min(units.length - 1, Math.floor(Math.log2(value) / 10))
  return `${(value / 1024 ** unit).toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}

function meter(row: Progress) {
  const amount = row.kind === "download"
    ? bytes(row.completed)
    : `${row.completed}/${row.total}`
  if (row.total === undefined) return `${amount} received`
  const fraction = Math.min(row.completed / row.total, 1)
  const filled = Math.floor(fraction * 10)
  return `${"█".repeat(filled)}${"░".repeat(10 - filled)} ${Math.floor(fraction * 100)}%  ${amount}`
}

export default Plugin.define({
  id: "local.task-progress.cli",
  setup(ctx) {
    const [rows, setRows] = createSignal<Row[]>([])
    const removeTool = ({ sessionID, assistantMessageID, id }: { sessionID: string; assistantMessageID: string; id: string }) => {
      const key = `${assistantMessageID}:${id}`
      setRows((current) => current.filter((row) => row.sessionID !== sessionID || row.key !== key))
    }
    const clearSession = ({ sessionID }: { sessionID: string }) => {
      setRows((current) => current.filter((row) => row.sessionID !== sessionID))
    }

    const stop = [
      ctx.data.on("session.tool.progress", ({ data }) => {
        const update = data.metadata.taskProgress
        if (!isProgress(update)) return
        const key = update.kind === "steps" ? "steps" : `${data.assistantMessageID}:${data.id}`
        const row = { ...update, key, sessionID: data.sessionID }
        setRows((current) => {
          const other = current.filter((entry) => entry.sessionID !== row.sessionID || entry.key !== key)
          if (row.kind === "steps" && row.completed === row.total) return other
          return [...other, row]
        })
      }),
      ctx.data.on("session.tool.success", ({ data }) => removeTool(data)),
      ctx.data.on("session.tool.failed", ({ data }) => removeTool(data)),
      ctx.data.on("session.execution.succeeded", ({ data }) => clearSession(data)),
      ctx.data.on("session.execution.failed", ({ data }) => clearSession(data)),
      ctx.data.on("session.execution.interrupted", ({ data }) => clearSession(data)),
      ctx.data.on("session.deleted", ({ data }) => clearSession(data)),
      ctx.ui.slot({
        append: "sidebar.content",
        render: ({ sessionID }) => {
          const active = () => rows().filter((row) => row.sessionID === sessionID)
          return (
            <box flexDirection="column">
              <text fg={ctx.theme.text.base}><b>Progress</b></text>
              <For each={active()} fallback={<text fg={ctx.theme.text.muted}>No active progress</text>}>
                {(row) => (
                  <box flexDirection="column">
                    <text fg={ctx.theme.text.base} truncate>{row.label.replace(/\s+/g, " ").trim()}</text>
                    <text fg={ctx.theme.text.muted} truncate>{meter(row)}</text>
                  </box>
                )}
              </For>
            </box>
          )
        },
      }),
    ]
    return () => stop.forEach((dispose) => dispose())
  },
})
