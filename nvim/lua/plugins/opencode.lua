---@type LazySpec
return {
  "nickjvandyke/opencode.nvim",
  enabled = vim.g.ai_provider == "opencode",
  branch = "main", -- The tagged releases target OpenCode v1.
  dependencies = {
    {
      ---@module "snacks"
      "folke/snacks.nvim",
      optional = false,
      opts = {
        input = {},
        picker = {},
      },
    },
  },
  config = function()
    local Promise = require "opencode.promise"
    local sessions = {}

    local function post(directory, path, body)
      return Promise.new(function(resolve, reject)
        vim.system(
          { "opencode", "api", "post", path, "--data", vim.json.encode(body) },
          { cwd = directory },
          vim.schedule_wrap(function(result)
            if result.code ~= 0 then return reject(result.stderr) end
            local ok, response = pcall(vim.json.decode, result.stdout)
            if not ok then return reject(response) end
            resolve(response.data)
          end)
        )
      end)
    end

    local function open_panel(directory)
      if not sessions[directory] then
        sessions[directory] = post(directory, "/api/session", { location = { directory = directory } }):catch(
          function(err)
            sessions[directory] = nil
            return Promise.reject(err)
          end
        )
      end
      return sessions[directory]:next(function(session)
        local panel = require("snacks.terminal").get({ "opencode", "--session", session.id }, {
          cwd = directory,
          count = 1,
          win = { position = "right" },
        })
        panel:show():focus()
        return session.id
      end)
    end

    local function report_error(err)
      if err then vim.notify(tostring(err), vim.log.levels.ERROR) end
    end

    local function show_panel() open_panel(vim.fn.getcwd()):catch(report_error) end

    local function ask_in_panel()
      local directory = vim.fn.getcwd()
      local context = require("opencode.context").new()
      require("opencode.ui.ask")
        .ask("@this: ", context)
        :next(function(input)
          context:clear()
          if vim.trim(input) == "" or vim.trim(input) == "@this:" then return end

          local text = context:render(input).output:plaintext()
          return open_panel(directory):next(
            function(id) return post(directory, "/api/session/" .. id .. "/prompt", { text = text }) end
          )
        end)
        :catch(report_error)
    end

    vim.g.opencode_opts = {
      server = {
        start = show_panel,
      },
    }
    vim.o.autoread = true

    vim.api.nvim_create_autocmd("WinEnter", {
      callback = function()
        local buf = vim.api.nvim_get_current_buf()
        if vim.bo[buf].buftype == "terminal" then
          local name = vim.api.nvim_buf_get_name(buf)
          if name:match "opencode" then vim.cmd "startinsert" end
        end
      end,
    })

    vim.keymap.set({ "n", "x" }, "<leader>k", show_panel, { desc = "Open opencode window" })
    vim.keymap.set({ "n", "x" }, "<C-a>", ask_in_panel, { desc = "Ask opencode…" })
    vim.keymap.set(
      { "n", "x" },
      "<C-x>",
      function() require("opencode").select() end,
      { desc = "Execute opencode action…" }
    )
  end,
}
