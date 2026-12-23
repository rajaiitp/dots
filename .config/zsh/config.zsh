export TODO_DIR="$HOME/notes"
export TODO_FILE="$TODO_DIR/todo.txt"

# pi: keep the provider's prompt cache for an hour instead of minutes, so a
# break doesn't make the next reply re-process the whole conversation.
export PI_CACHE_RETENTION=long

[[ -r "$HOME/.cargo/env" ]] && source "$HOME/.cargo/env"

[[ -r "${XIAOMI_PROJECTS_ROOT:-$HOME/xiaomi-pad-projects}/host/tablet.zsh" ]] &&
  source "${XIAOMI_PROJECTS_ROOT:-$HOME/xiaomi-pad-projects}/host/tablet.zsh"

# Lightpanda (headless browser) sends usage telemetry unless this is set.
export LIGHTPANDA_DISABLE_TELEMETRY=true
