#!/usr/bin/env bash
# Apps and services carried over from Omarchy to CachyOS, in the groups chosen on
# 21 Dec 2026: CLI and dev tools, system services, audio firmware. Desktop apps were left
# out; the full Omarchy list is in ~/omarchy-archive-20261221/packages-explicit.txt.
# Re-runnable.
#
#   sudo system/cachyos-apps.sh
set -Eeuo pipefail

USER_NAME=raja
UNITS=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/units

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '\n==> %s\n' "$*"; }
[[ $EUID -eq 0 ]] || die "Run with sudo."
[[ $(findmnt -no OPTIONS / | tr , '\n' | grep '^subvol=') == 'subvol=/@cachyos' ]] || die "Not running on CachyOS."

CLI=(
  starship zoxide bash-completion fd ripgrep tmux htop whois inetutils aria2 rclone yt-dlp  # tldr: CachyOS's tealdeer
  github-cli lazygit uv mise usage go rustup ruby cmake lua51 luarocks tree-sitter-cli typst
  claude-code opencode playwright-cli tuicr yay pacman-contrib plocate arch-install-scripts
  gptfdisk exfatprogs android-tools android-udev wtype inotify-tools
  imagemagick tesseract tesseract-data-eng zbar qrencode tdf
  ttf-atkinson-hyperlegible noto-fonts-cjk
)
SYSTEM=(
  ufw tailscale docker docker-buildx docker-compose podman crun qemu-user-static-binfmt
  cups cups-filters cups-pk-helper system-config-printer avahi nss-mdns
  fwupd gnome-keyring bolt udiskie gvfs-mtp gvfs-smb gvfs-nfs power-profiles-daemon
)
AUDIO=(sof-firmware alsa-utils pipewire-alsa pipewire-jack gst-plugin-pipewire rtkit pamixer)
AUR=(tuios-bin plannotator-tui-bin) # recipes vetted 21 Dec 2026: upstream release binaries, pinned sha256

log "Repo packages"
# -Syu: refresh and upgrade with the install (stale package lists give 404s and signature errors).
# pipewire-jack replaces jack2 (pulled in earlier as a dependency); --ask 4 says yes to that swap.
pacman -Syu --needed --noconfirm --ask 4 "${CLI[@]}" "${SYSTEM[@]}" "${AUDIO[@]}"

log "AUR packages (built as $USER_NAME; makepkg refuses root)"
for p in "${AUR[@]}"; do
  pacman -Q "$p" >/dev/null 2>&1 && { echo "$p already installed"; continue; }
  d=/tmp/aur/$p
  [[ -d $d ]] || runuser -u "$USER_NAME" -- git clone -q --depth 1 "https://aur.archlinux.org/$p.git" "$d"
  ls "$d"/*.pkg.tar.zst >/dev/null 2>&1 || runuser -u "$USER_NAME" -- bash -c "cd '$d' && makepkg -f --noconfirm"
  pacman -U --noconfirm "$d"/*.pkg.tar.zst
done

log "Your own system services (system/units)"
# Battery charge thresholds 45-50 %; Wi-Fi driver (ath11k) unloaded before sleep.
install -m644 "$UNITS"/thinkpad-charge-threshold.service "$UNITS"/ath11k-sleep.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now thinkpad-charge-threshold.service
systemctl enable ath11k-sleep.service

log "Firewall: deny incoming; allow LocalSend and Docker's DNS"
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow 53317/tcp comment LocalSend >/dev/null
ufw allow 53317/udp comment LocalSend >/dev/null
for net in 172.16.0.0/12 192.168.0.0/16; do
  ufw allow proto udp from "$net" to 172.17.0.1 port 53 comment allow-docker-dns >/dev/null
done
ufw --force enable
systemctl enable ufw.service

log "Services"
systemctl enable --now tailscaled.service docker.service cups.socket avahi-daemon.service power-profiles-daemon.service
usermod -aG docker "$USER_NAME"

log "Done"
ufw status | head -3
systemctl is-active tailscaled docker cups.socket avahi-daemon power-profiles-daemon thinkpad-charge-threshold | paste -sd' '
