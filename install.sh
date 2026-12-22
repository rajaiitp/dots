#!/usr/bin/env bash
# Link these dotfiles into $HOME on the CachyOS laptop, and set up what they need.
# Packages and system settings come from system/ (cachyos-apps.sh,
# setup-cachyos-desktop.sh). Re-runnable: anything in a link's way is moved aside
# to NAME.bak.TIMESTAMP, never deleted.
#
#   ./install.sh             links, pi packages, herdr-resume, zsh with Zimfw, patched tuios
#   ./install.sh links       links only
#   ./install.sh --dry-run   show what would happen, change nothing
set -uo pipefail

DOTS=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
DRY=0 LINKS_ONLY=0
for arg in "$@"; do
  case $arg in
    --dry-run | -n) DRY=1 ;;
    links) LINKS_ONLY=1 ;;
    -h | --help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown argument: $arg (see --help)" >&2; exit 2 ;;
  esac
done

failed=()
step() { printf '\n== %s\n' "$*"; }
run() { # print, then run unless --dry-run; failures are listed at the end
  printf '  $ %s\n' "$*"
  ((DRY)) && return 0
  "$@" || { failed+=("$*"); return 1; }
}

# link SRC DST: make DST a symlink to SRC.
link() {
  local src=$1 dst=$2
  [[ -e $src ]] || { echo "  ! not in dots: $src"; return; }
  if [[ -L $dst && $(readlink "$dst") == "$src" ]]; then
    echo "  ok ${dst/#$HOME/\~}"
    return
  fi
  if [[ -e $dst || -L $dst ]]; then run mv "$dst" "$dst.bak.$(date +%Y%m%d%H%M%S)"; fi
  run mkdir -p "$(dirname "$dst")"
  run ln -s "$src" "$dst"
}

# Whole folders in ~/.config. Files the apps write there are kept out of git by .gitignore.
CONFIG_DIRS=(
  ghostty git herdr herdr-app herdr-core herdr-resume hypr mddog mise noctalia nvim
  pipewire plannotator-tui qutebrowser tmux tuicr tuios wireplumber zsh
)

link_all() {
  step "links"
  link "$DOTS/.zshrc" "$HOME/.zshrc"
  link "$DOTS/.zimrc" "$HOME/.zimrc"
  link "$DOTS/.gitconfig" "$HOME/.gitconfig"
  link "$DOTS/.pi" "$HOME/.pi"
  link "$DOTS/mimeapps.list" "$HOME/.config/mimeapps.list"
  local d f
  for d in "${CONFIG_DIRS[@]}"; do link "$DOTS/.config/$d" "$HOME/.config/$d"; done
  # Single files: configs, personal scripts, and user services. Services are only
  # linked; enable one with `systemctl --user enable --now UNIT`.
  for f in "$DOTS/.config/starship.toml" "$DOTS/.config/xdg-terminals.list" \
    "$DOTS"/.local/bin/* "$DOTS"/.config/systemd/user/*; do
    [[ -f $f ]] && link "$f" "$HOME/${f#"$DOTS"/}"
  done
  # Commands that live inside the linked folders.
  link "$HOME/.config/herdr-app/mods/md-view/mdd-wrapper.sh" "$HOME/.local/bin/mdd"
  link "$DOTS/.config/herdr-app/mods/browser/bin/herdr-browser" "$HOME/.local/bin/herdr-browser"
  link "$DOTS/.config/qutebrowser/bin/qbctl" "$HOME/.local/bin/qbctl"
  link "$HOME/.pi/agent/extensions/chief/bin/chief-merge" "$HOME/.local/bin/chief-merge"
}

setup() {
  step "pi: npm packages from .pi/agent/npm"
  run "$DOTS/.pi/install.sh"

  step "herdr-resume: restart agents in Herdr terminals after a reboot"
  run "$DOTS/.config/herdr-resume/herdr-resume" install

  step "zsh with Zimfw"
  local zim=${ZIM_HOME:-$HOME/.zim}
  [[ -r $zim/zimfw.zsh ]] ||
    run curl -fsSL --create-dirs -o "$zim/zimfw.zsh" https://raw.githubusercontent.com/zimfw/zimfw/master/zimfw.zsh
  run zsh -c "ZIM_HOME='$zim'; source \"\$ZIM_HOME/zimfw.zsh\" install"
  if [[ $(getent passwd "$USER" | cut -d: -f7) != */zsh ]]; then run chsh -s "$(command -v zsh)"; fi

  step "tuios with the unified agent sidebar (~/.local/bin/tuios, built from source)"
  run bash "$DOTS/.config/tuios/patch/install-unified-sidebar.sh" --install &&
    run "$HOME/.local/bin/tuios" integration install pi
}

link_all
((LINKS_ONLY)) || setup

if ((${#failed[@]})); then
  printf '\nFailed:\n'
  printf '  %s\n' "${failed[@]}"
  exit 1
fi
printf '\nDone.\n'
