# export PATH="/root/.local/bin:$PATH"
export EDITOR=nvim 

if status is-interactive
    # Commands to run in interactive sessions can go here

  starship init fish | source
  zoxide init fish | source

end

# Aliases
alias ls="ls -G"
alias l="ll"
alias copy="xclip -selection clipboard"
alias calc="fend"
alias y="yazi"

alias activate="source .venv/bin/activate.fish"

fish_add_path ~/.local/bin
fish_add_path ~/.cargo/bin
fish_add_path /home/schluis/.opencode/bin

# function opencode
#     source /home/schluis/.config/op/plugins.sh
#     set -lx ANTHROPIC_API_KEY "op://Private/Anthropic API Key/api key"
#     op run -- kitty sh -lc 'command opencode '$argv
# end

