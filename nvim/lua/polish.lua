-- AstroNvim loads the legacy nvim-treesitter directives during Lazy setup.
-- Neovim 0.12 passes a list of nodes for each capture to directive handlers.
if vim.fn.has "nvim-0.12" == 1 then
  local language_aliases = { ex = "elixir", pl = "perl", sh = "bash", uxn = "uxntal", ts = "typescript" }

  vim.treesitter.query.add_directive("set-lang-from-info-string!", function(match, _, source, predicate, metadata)
    local nodes = match[predicate[2]]
    local node = nodes and nodes[#nodes]
    if not node then return end

    local alias = vim.treesitter.get_node_text(node, source):lower()
    metadata["injection.language"] = vim.filetype.match { filename = "a." .. alias } or language_aliases[alias] or alias
  end, { force = true })
end
