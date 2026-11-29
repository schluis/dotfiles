import { Plugin } from "@opencode/plugin"
import { download } from "./download"

export default Plugin.define({
  id: "local.task-progress",
  async setup(ctx) {
    await ctx.tool.transform((editor) => {
      editor.add({
        name: "download_with_progress",
        description: "Download an HTTP(S) file and show live transfer progress in the user's sidebar. Prefer this over shell downloads when saving a file to disk. The destination folder must exist and the destination file must not exist.",
        options: { codemode: false },
        input: {
          type: "object",
          properties: {
            url: { type: "string", minLength: 1 },
            path: { type: "string", minLength: 1, description: "Destination file path, relative to the session directory or absolute." },
          },
          required: ["url", "path"],
          additionalProperties: false,
        },
        async execute(input, context) {
          const { destination, received } = await download(input as { url: string; path: string }, {
            directory: ctx.location.directory,
            worktree: ctx.location.project.directory,
            signal: context.signal,
            permit: (action, resources, save = resources) => ctx.permission.assert({
              sessionID: context.sessionID,
              agent: context.agent,
              source: { type: "tool", messageID: context.messageID, id: context.id },
              action,
              resources,
              save,
            }),
            progress: (label, completed, total) => context.progress({
              taskProgress: { kind: "download", label, completed, total },
            }),
          })
          return { content: `Downloaded ${received} bytes to ${destination}` }
        },
      })
      editor.add({
        name: "report_progress",
        description: "Show a sidebar progress bar for a longer task with a known number of steps or items. Report actual counts at the start and when they change, using a short label. The bar clears at completion or when the turn ends. Do not estimate percentages.",
        options: { codemode: false },
        input: {
          type: "object",
          properties: {
            label: { type: "string", minLength: 1, maxLength: 100 },
            completed: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
            total: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
          },
          required: ["label", "completed", "total"],
          additionalProperties: false,
        },
        async execute(input, context) {
          const { label, completed, total } = input as { label: string; completed: number; total: number }
          if (completed > total) throw new Error("Completed cannot exceed total.")
          await context.progress({ taskProgress: { kind: "steps", label, completed, total } })
          return { content: `Progress: ${completed}/${total}` }
        },
      })
    })

    await ctx.session.hook("context", (event) => {
      if (event.tools.download_with_progress) {
        event.system.push({
          type: "text",
          text: "The user wants sidebar progress when it can be measured. Prefer download_with_progress when asked to download a file to disk.",
        })
      }
      if (event.tools.report_progress) {
        event.system.push({
          type: "text",
          text: "Use report_progress for longer tasks with a real total, such as a known batch of files or steps. Update it at meaningful milestones; skip it for quick tasks or when the total is unknown.",
        })
      }
    })
  },
})
