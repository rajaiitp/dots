#!/usr/bin/env bash
# Desktop for CachyOS (after install-cachyos-subvol.sh): Hyprland with the config in
# ~/.config/hypr-cachyos, plus Herdr and Chrome from Omarchy's repo. Re-runnable.
#
#   sudo ./setup-cachyos-desktop.sh
#
# Run it on CachyOS only (it refuses on Omarchy). It changes CachyOS's /etc and
# /usr/local, never the shared home folder.
set -Eeuo pipefail

USER_NAME=raja
CFG=/home/$USER_NAME/.config/hypr-cachyos
OMARCHY_KEYS=${OMARCHY_KEYS:-/tmp/omarchy-ref/keyrings}  # copied from Omarchy's /usr/share/pacman/keyrings

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "Run with sudo."
[[ $(findmnt -no OPTIONS / | tr , '\n' | grep '^subvol=') == 'subvol=/@cachyos' ]] || die "Not running on CachyOS (@cachyos)."
[[ -f $CFG/hyprland.lua ]] || die "Missing $CFG/hyprland.lua."

PKGS=(
  # Desktop tools in place of Omarchy's shell
  waybar fuzzel hyprlock hypridle hyprsunset mako swaybg wl-clipboard grim slurp
  brightnessctl playerctl hyprpicker libnotify jq socat otf-font-awesome
  nautilus qutebrowser imv mpv btop neovim
  pavucontrol wiremix network-manager-applet blueman
  # AMD Vulkan driver, named so pacman doesn't pick mesa-git for herdr-app
  vulkan-radeon
  # From Omarchy's repo
  herdr herdr-app herdr-core google-chrome
)

# 1. Omarchy's repo, last in pacman.conf: pacman takes a package from the first repo that
#    has it, so this only supplies what CachyOS lacks, never core packages.
if ! grep -q '^\[omarchy\]' /etc/pacman.conf; then
  [[ -f $OMARCHY_KEYS/omarchy.gpg ]] || die "Omarchy keyring not found in $OMARCHY_KEYS."
  pacman-key --add "$OMARCHY_KEYS/omarchy.gpg" >/dev/null
  while IFS=: read -r key _; do
    [[ $key =~ ^[0-9A-F]{40}$ ]] && pacman-key --lsign-key "$key" >/dev/null 2>&1
  done <"$OMARCHY_KEYS/omarchy-trusted"
  cat >>/etc/pacman.conf <<'EOF'

# Omarchy repo, LAST on purpose: pacman takes a package from the first repo that has it,
# so this only supplies what CachyOS lacks (herdr, google-chrome), never core packages.
[omarchy]
SigLevel = Required DatabaseOptional
Server = https://pkgs.omarchy.org/stable/$arch
EOF
  pacman -Sy --noconfirm
fi

# 2. Packages.
pacman -S --needed --noconfirm "${PKGS[@]}"

# 3. A session entry that starts Hyprland with the CachyOS config, under uwsm (which also
#    starts graphical-session.target, so the user services in ~/.config/systemd/user run).
install -Dm644 /dev/stdin /usr/local/share/wayland-sessions/hyprland-cachyos.desktop <<EOF
[Desktop Entry]
Name=Hyprland (CachyOS config)
Comment=Hyprland with ~/.config/hypr-cachyos
Exec=start-hyprland -- --config $CFG/hyprland.lua
TryExec=start-hyprland
DesktopNames=Hyprland
Type=Application
EOF

install -Dm755 /dev/stdin /usr/local/bin/hypr-cachyos <<'EOF'
#!/bin/sh
# Start Hyprland with the CachyOS config from a text console.
exec uwsm start -e -D Hyprland hyprland-cachyos.desktop
EOF

# 4. Log in on tty1 and the desktop starts (CachyOS's /etc only; Omarchy uses greetd).
install -Dm644 /dev/stdin /etc/profile.d/zz-hyprland-tty1.sh <<'EOF'
# Start Hyprland after logging in on tty1 (other consoles stay text).
if [ -z "$WAYLAND_DISPLAY" ] && [ "$(tty)" = /dev/tty1 ] && uwsm check may-start >/dev/null 2>&1; then
  exec /usr/local/bin/hypr-cachyos
fi
EOF

echo "Done. Start the desktop with: hypr-cachyos  (or log in on tty1)."
