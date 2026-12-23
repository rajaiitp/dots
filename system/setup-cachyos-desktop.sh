#!/usr/bin/env bash
# Desktop for CachyOS (after install-cachyos-subvol.sh): Hyprland with ~/.config/hypr
# (CachyOS's official setup with the Noctalia shell, combined with Raja's own files) behind
# SDDM, the login screen a regular CachyOS Hyprland install uses, plus Herdr and Chrome from
# Omarchy's repo. CachyOS becomes the default boot entry. Re-runnable.
#
#   sudo ./setup-cachyos-desktop.sh
#
# Run it on CachyOS only (it refuses on Omarchy). It changes CachyOS's /etc and
# /usr/local, never the shared home folder.
set -Eeuo pipefail

USER_NAME=raja
CFG=/home/$USER_NAME/.config/hypr
OMARCHY_KEYS=${OMARCHY_KEYS:-/tmp/omarchy-ref/keyrings}  # copied from Omarchy's /usr/share/pacman/keyrings

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "Run with sudo."
[[ $(findmnt -no OPTIONS / | tr , '\n' | grep '^subvol=') == 'subvol=/@cachyos' ]] || die "Not running on CachyOS (@cachyos)."
[[ -f $CFG/hyprland.lua ]] || die "Missing $CFG/hyprland.lua."

PKGS=(
  # Noctalia (the shell: bar, launcher, notifications, lock, idle) and CachyOS's theming
  noctalia adw-gtk-theme qt6ct swash awesome-terminal-fonts bibata-cursor-theme xsettingsd
  cachyos-wallpapers
  # Tools the keys and personal files call
  hyprsunset wl-clipboard grim slurp brightnessctl playerctl hyprpicker libnotify jq socat
  otf-font-awesome nautilus imv mpv btop neovim pavucontrol wiremix
  # (AUR, by hand: lightpanda-bin, the agents' headless browser for lightpanda-mcp and webwatch)
  # AMD Vulkan driver, named so pacman doesn't pick mesa-git for herdr-app
  vulkan-radeon
  # Login screen and CachyOS's theme for it
  sddm cachyos-themes-sddm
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

# Replaced by Noctalia (21 Dec 2026): removed if still installed.
RETIRED=(waybar fuzzel hyprlock hypridle mako swaybg network-manager-applet blueman)

# 2. Hyprland's stock pair would show two entries, one of them bypassing uwsm (then
#    graphical-session.target and the user services in ~/.config/systemd/user don't start).
#    Keep them out of the login screen, now and after updates; step 4 adds one entry.
if ! grep -q '^NoExtract = usr/share/wayland-sessions/hyprland' /etc/pacman.conf; then
  sed -i '/^\[options\]$/a NoExtract = usr/share/wayland-sessions/hyprland.desktop usr/share/wayland-sessions/hyprland-uwsm.desktop' /etc/pacman.conf
fi

# 3. Packages.
pacman -S --needed --noconfirm "${PKGS[@]}"
rm -f /usr/share/wayland-sessions/hyprland.desktop /usr/share/wayland-sessions/hyprland-uwsm.desktop
retired=()
for p in "${RETIRED[@]}"; do pacman -Q "$p" >/dev/null 2>&1 && retired+=("$p"); done
(( ${#retired[@]} )) && pacman -Rns --noconfirm "${retired[@]}"

# 4. Session entries, the same pair as Hyprland's stock ones. The login screen shows
#    "Hyprland", which starts the session under uwsm (that also starts graphical-session.target,
#    so the user services in ~/.config/systemd/user run). uwsm then runs the inner entry,
#    which SDDM hides (NoDisplay; uwsm refuses Hidden ones). It must run start-hyprland
#    itself: uwsm's start_hyprland plugin keys on that name.
install -Dm644 /dev/stdin /usr/local/share/wayland-sessions/hyprland-cachyos.desktop <<EOF
[Desktop Entry]
Name=Hyprland (inner)
Comment=Started by hyprland-cachyos-uwsm.desktop; reads ~/.config/hypr
Exec=start-hyprland
TryExec=start-hyprland
DesktopNames=Hyprland
NoDisplay=true
Type=Application
EOF
install -Dm644 /dev/stdin /usr/local/share/wayland-sessions/hyprland-cachyos-uwsm.desktop <<'EOF'
[Desktop Entry]
Name=Hyprland
Comment=Hyprland with ~/.config/hypr, managed by uwsm
Exec=uwsm start -e -D Hyprland hyprland-cachyos.desktop
TryExec=uwsm
DesktopNames=Hyprland
Type=Application
EOF

install -Dm755 /dev/stdin /usr/local/bin/hypr-cachyos <<'EOF'
#!/bin/sh
# Start Hyprland (~/.config/hypr) from a text console.
exec uwsm start -e -D Hyprland hyprland-cachyos.desktop
EOF

# 5. The login screen (replaces the earlier tty1 autostart).
rm -f /etc/profile.d/zz-hyprland-tty1.sh
install -Dm644 /dev/stdin /etc/sddm.conf.d/10-cachyos.conf <<'EOF'
[Theme]
# CachyOS's themes: cachyos-softgrey, cachyos-simplyblack
Current=cachyos-softgrey
EOF
systemctl enable sddm.service

# 6. CachyOS first in the firmware boot order (Omarchy was removed on 21 Dec 2026).
#    The order before is saved below.
# Capture first: awk's early exit would close the pipe, and pipefail would end the script.
efi=$(efibootmgr)
entry=$(awk '/ CachyOS\t|\* CachyOS/{x=$1; sub(/^Boot/,"",x); sub(/\*.*/,"",x); print x; exit}' <<<"$efi")
[[ $entry =~ ^[0-9A-Fa-f]{4}$ ]] || die "No 'CachyOS' UEFI entry found."
order=$(awk -F': ' '/^BootOrder:/{print $2}' <<<"$efi")
if [[ ${order%%,*} != "$entry" ]]; then
  mkdir -p /root/.local/state
  echo "$order" >/root/.local/state/bootorder-before-cachyos-default
  rest=$(tr ',' '\n' <<<"$order" | grep -vx "$entry" | paste -sd,)
  efibootmgr -q -o "$entry,$rest"
fi
efibootmgr | grep -E '^BootOrder'

echo "Done. Reboot: the login screen comes up. 'hypr-cachyos' still starts the desktop from a text console."
