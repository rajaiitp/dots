#!/usr/bin/env bash
# Install CachyOS into a new btrfs subvolume (@cachyos) beside Omarchy, on this exact machine.
#
# Nothing of Omarchy is modified: not @ (its root), not Limine, not its UKIs, not the LUKS
# header. CachyOS gets its own subvolume, its own UKI file on the ESP and its own UEFI entry.
# Both systems share @home, @log and @pkg, and the one LUKS passphrase. Inside CachyOS the ESP
# is mounted at /efi, so CachyOS packages that write to /boot can't overwrite Omarchy's files.
# First boot is a text console: the shared ~/.config/hypr loads Omarchy's files, which CachyOS lacks.
#
#   sudo ./install-cachyos-subvol.sh plan      # show what would be done, change nothing
#   sudo ./install-cachyos-subvol.sh install   # do it (idempotent: rerun after a failure)
#   sudo ./install-cachyos-subvol.sh status    # what exists so far
#
# Later, once CachyOS is proven:  btrfs subvolume delete /mnt/btrfs-top/@   (Omarchy gone),
# and remove the Limine entries. Not done by this script.
set -Eeuo pipefail
IFS=$'\n\t'

DISK=/dev/nvme0n1
ESP_PART=2
ESP=/boot                                   # Omarchy's /boot mount = the ESP
LUKS_UUID=76ece477-288d-4240-a2e8-0dc3321e342a
MAPPER=omarchy_root
FS_UUID=2bb2ebda-1a61-42f5-b9a9-4e11a17c9cbc
SUBVOL=@cachyos
TOP=/mnt/btrfs-top                          # the filesystem's top level (subvolid=5)
TARGET=/mnt/cachyos
ISO=/home/raja/Downloads/cachyos-desktop-linux-261123.iso
ISO_MNT=/mnt/iso
AIR=/mnt/airootfs
UKI_NAME=cachyos-linux.efi
LABEL='CachyOS'
HOSTNAME=rajarchy
USER_NAME=raja
USER_UID=1000
STATE=/root/.local/state/install-cachyos.env

PKGS=(
  base base-devel linux-cachyos linux-cachyos-headers linux-firmware amd-ucode
  cachyos-keyring cachyos-mirrorlist cachyos-v4-mirrorlist cachyos-settings
  mkinitcpio cryptsetup btrfs-progs dosfstools efibootmgr
  networkmanager iwd bluez bluez-utils pipewire pipewire-pulse wireplumber
  zram-generator zsh git nano vim sudo man-db man-pages openssh
  hyprland xdg-desktop-portal-hyprland uwsm polkit-gnome
  ghostty noto-fonts noto-fonts-emoji ttf-jetbrains-mono-nerd
  fish cachyos-fish-config micro paru
)

log()  { printf '\n==> %s\n' "$*"; }
die()  { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
need_root() { [[ $EUID -eq 0 ]] || die "Run with sudo."; }
need_cmd()  { command -v "$1" >/dev/null 2>&1 || die "Missing command: $1"; }

# ---------------------------------------------------------------- guards

preflight() {
  need_root
  for c in pacstrap arch-chroot btrfs cryptsetup efibootmgr mkinitcpio sha256sum; do need_cmd "$c"; done
  [[ -b ${DISK}p${ESP_PART} ]] || die "ESP partition not found."
  [[ $(findmnt -no SOURCE "$ESP") == "${DISK}p${ESP_PART}" ]] || die "$ESP is not the ESP."
  [[ $(findmnt -no UUID /) == "$FS_UUID" ]] || die "Root filesystem UUID differs; wrong machine?"
  [[ $(findmnt -no OPTIONS / | tr , '\n' | grep '^subvol=') == 'subvol=/@' ]] || die "Not running from Omarchy's @ subvolume."
  [[ $(cryptsetup luksUUID "${DISK}p5") == "$LUKS_UUID" ]] || die "LUKS UUID differs."
  [[ -f $ISO ]] || die "ISO not found: $ISO"
  [[ -z $(efibootmgr | awk -F: '/^BootNext:/{print $2}') ]] || die "BootNext is set; refusing."
  local free; free=$(df -B1 --output=avail / | awk 'NR==2{print $1}')
  (( free >= 12 * 1024**3 )) || die "Less than 12 GiB free on the btrfs filesystem."
  local esp_free; esp_free=$(df -B1 --output=avail "$ESP" | awk 'NR==2{print $1}')
  (( esp_free >= 300 * 1024**2 )) || die "ESP has less than 300 MiB free."
}

mount_top() {
  mkdir -p "$TOP"
  mountpoint -q "$TOP" || mount -o subvolid=5 "/dev/mapper/$MAPPER" "$TOP"
  [[ -d $TOP/@ && -d $TOP/@home ]] || die "Expected @ and @home at the btrfs top level."
}

mount_iso() {
  mkdir -p "$ISO_MNT" "$AIR"
  mountpoint -q "$ISO_MNT" || mount -o loop,ro "$ISO" "$ISO_MNT"
  mountpoint -q "$AIR" || mount -t squashfs -o loop,ro "$ISO_MNT/arch/x86_64/airootfs.sfs" "$AIR"
  [[ -f $AIR/usr/share/pacman/keyrings/cachyos.gpg ]] || die "CachyOS keyring not in the ISO."
}

cleanup() {
  # Never kill processes here: the target shares its filesystem with the running system.
  set +e
  pkill -f "gpg-agent --homedir $TARGET/" 2>/dev/null
  mountpoint -q "$TARGET" && { umount -R "$TARGET" || echo "note: $TARGET still busy; unmount it later"; }
  mountpoint -q "$AIR" && umount "$AIR"
  mountpoint -q "$ISO_MNT" && umount "$ISO_MNT"
  mountpoint -q "$TOP" && umount "$TOP"
}

# ---------------------------------------------------------------- pacman config for the target

cpu_repos() {
  # Same rule as CachyOS's installer (detect-architecture): Zen 4/5 with AVX-512 -> znver4.
  local fam mod
  fam=$(grep -m1 -Po 'cpu family\s+:\s+\K\d+' /proc/cpuinfo)
  mod=$(grep -m1 -Po '^model\s+:\s+\K\d+' /proc/cpuinfo)
  if grep -qw avx512f /proc/cpuinfo && { [[ $fam -eq 26 ]] || { [[ $fam -eq 25 ]] && { ((mod>=16 && mod<=31)) || ((mod>=96 && mod<=175)); }; }; }; then
    echo znver4
  elif grep -q 'x86-64-v4 (supported' <<<"$(/lib/ld-linux-x86-64.so.2 --help)"; then
    echo v4
  else
    echo v3
  fi
}

write_pacman_conf() {  # $1 = file
  local tier; tier=$(cpu_repos)
  local ml=cachyos-v4-mirrorlist; [[ $tier == v3 ]] && ml=cachyos-v3-mirrorlist
  {
    cat <<'EOF'
[options]
HoldPkg = pacman glibc
Architecture = auto
Color
CheckSpace
VerbosePkgLists
ParallelDownloads = 8
SigLevel = Required DatabaseOptional
LocalFileSigLevel = Optional

EOF
    for r in "cachyos-$tier" "cachyos-core-$tier" "cachyos-extra-$tier"; do
      printf '[%s]\nInclude = /etc/pacman.d/%s\n\n' "$r" "$ml"
    done
    cat <<'EOF'
[cachyos]
Include = /etc/pacman.d/cachyos-mirrorlist

[core]
Include = /etc/pacman.d/mirrorlist

[extra]
Include = /etc/pacman.d/mirrorlist

[multilib]
Include = /etc/pacman.d/mirrorlist
EOF
  } >"$1"
  echo "$tier"
}

# A host-side pacman config that uses the target's repos but the host's keyring (plus CachyOS's key).
host_pacman_conf() {
  local d=/root/.cache/install-cachyos; mkdir -p "$d"
  write_pacman_conf "$d/pacman.conf" >/dev/null
  cp "$AIR"/etc/pacman.d/{cachyos-mirrorlist,cachyos-v3-mirrorlist,cachyos-v4-mirrorlist} "$d/"
  cp /etc/pacman.d/mirrorlist "$d/mirrorlist"
  sed -i "s|/etc/pacman.d/|$d/|" "$d/pacman.conf"
  # The host runs Arch's pacman, whose "auto" means plain x86_64. CachyOS's pacman fork (installed
  # into the target) understands its optimised architectures; the host needs them listed.
  sed -i 's/^Architecture = auto$/Architecture = x86_64 x86_64_v3 x86_64_v4 znver4/' "$d/pacman.conf"
  echo "$d/pacman.conf"
}

import_cachyos_key() {
  # Into the host keyring, so pacstrap can verify the downloads. Keys come from the verified ISO.
  pacman-key --add "$AIR/usr/share/pacman/keyrings/cachyos.gpg" >/dev/null
  # cachyos-trusted lines are "FINGERPRINT:TRUSTLEVEL:".
  local key n=0
  while IFS=: read -r key _; do
    [[ $key =~ ^[0-9A-F]{40}$ ]] || continue
    pacman-key --lsign-key "$key" >/dev/null 2>&1 || die "Could not locally sign CachyOS key $key."
    n=$((n + 1))
  done <"$AIR/usr/share/pacman/keyrings/cachyos-trusted"
  (( n > 0 )) || die "No CachyOS key found in cachyos-trusted."
}

# ---------------------------------------------------------------- steps

plan() {
  preflight
  echo "Would do, in order:"
  echo "  1. mount the btrfs top level at $TOP; create subvolume $SUBVOL (skip if present)"
  echo "  2. mount $SUBVOL at $TARGET (the ESP stays where it is; only one new file is copied to it in step 6)"
  echo "  3. import CachyOS's signing key from the verified ISO; repos tier: $(cpu_repos)"
  echo "  4. pacstrap ${#PKGS[@]} packages into $TARGET (download ~2.5 GB)"
  echo "  5. write fstab (/, @home, @log, @pkg, ESP at /efi), sd-encrypt via kernel cmdline,"
  echo "     locale/keymap/timezone/hostname, zram swap, user $USER_NAME (uid $USER_UID, same password as now),"
  echo "     Wi-Fi profiles copied, NetworkManager + resolved + bluetooth on; boots to a text console"
  echo "  6. build a UKI (linux-cachyos) -> $ESP/EFI/Linux/$UKI_NAME (new file only)"
  echo "  7. efibootmgr --create-only: UEFI entry '$LABEL' (not default; BootOrder unchanged)"
  echo
  echo "Never touched: $TOP/@, Limine, $ESP/EFI/Linux/omarchy_*.efi, rescue, LUKS header, BootOrder."
}

status() {
  need_root; mount_top
  echo "subvolume $SUBVOL: $([[ -d $TOP/$SUBVOL ]] && echo present || echo absent)"
  [[ -f $TOP/$SUBVOL/etc/os-release ]] && echo "  os-release: $(grep PRETTY_NAME "$TOP/$SUBVOL/etc/os-release")"
  [[ -d $TOP/$SUBVOL/usr/lib/modules ]] && echo "  kernels: $(ls "$TOP/$SUBVOL/usr/lib/modules" | tr '\n' ' ')"
  echo "UKI on ESP: $([[ -f $ESP/EFI/Linux/$UKI_NAME ]] && stat -c '%s bytes, %y' "$ESP/EFI/Linux/$UKI_NAME" || echo absent)"
  echo "UEFI entry: $(efibootmgr | grep -F "$LABEL" || echo absent)"
  [[ -f $STATE ]] && cat "$STATE"
  umount "$TOP"
}

do_install() {  # not "install": that would shadow the install(1) command used below
  preflight
  trap cleanup EXIT
  mount_top; mount_iso
  local tier; tier=$(cpu_repos)

  log "1/7 subvolume $SUBVOL"
  if [[ ! -d $TOP/$SUBVOL ]]; then
    btrfs subvolume create "$TOP/$SUBVOL" >/dev/null
  fi
  mkdir -p "$TARGET"
  mountpoint -q "$TARGET" || mount -o "subvol=$SUBVOL,compress=zstd:1,noatime" "/dev/mapper/$MAPPER" "$TARGET"

  log "2/7 keys and repos ($tier)"
  import_cachyos_key
  local hconf; hconf=$(host_pacman_conf)
  pacman -Sy --config "$hconf" >/dev/null

  log "3/7 pacstrap (${#PKGS[@]} packages)"
  if [[ ! -f $TARGET/etc/os-release ]] || ! arch-chroot "$TARGET" pacman -Q linux-cachyos >/dev/null 2>&1; then
      # No -K/-G: the target starts with a copy of the host's keyring, which now trusts CachyOS's key
    # (an empty keyring couldn't verify CachyOS's packages). -M: our own mirrorlists;
    # -c: use the host's package cache (@pkg is shared anyway).
    pacstrap -M -c -C "$hconf" "$TARGET" "${PKGS[@]}"
  fi
  # The target's own repo config, mirrorlists and keyring.
  write_pacman_conf "$TARGET/etc/pacman.conf" >/dev/null
  install -m644 "$AIR"/etc/pacman.d/{cachyos-mirrorlist,cachyos-v3-mirrorlist,cachyos-v4-mirrorlist} "$TARGET/etc/pacman.d/"
  install -m644 /etc/pacman.d/mirrorlist "$TARGET/etc/pacman.d/mirrorlist"
  arch-chroot "$TARGET" pacman-key --populate archlinux cachyos >/dev/null 2>&1

  log "4/7 system files"
  cat >"$TARGET/etc/fstab" <<EOF
# CachyOS in subvolume $SUBVOL; home, logs and package cache shared with Omarchy.
UUID=$FS_UUID  /                      btrfs  rw,noatime,compress=zstd:1,ssd,space_cache=v2,subvol=/$SUBVOL  0 0
UUID=$FS_UUID  /home                  btrfs  rw,noatime,compress=zstd:1,ssd,space_cache=v2,subvol=/@home     0 0
UUID=$FS_UUID  /var/log               btrfs  rw,noatime,compress=zstd:1,ssd,space_cache=v2,subvol=/@log      0 0
UUID=$FS_UUID  /var/cache/pacman/pkg  btrfs  rw,noatime,compress=zstd:1,ssd,space_cache=v2,subvol=/@pkg      0 0
UUID=$(findmnt -no UUID "$ESP")  /efi  vfat  rw,relatime,fmask=0077,dmask=0077,utf8  0 2
EOF
  mkdir -p "$TARGET"/{home,var/log,var/cache/pacman/pkg,efi}
  cp /etc/locale.gen "$TARGET/etc/locale.gen" 2>/dev/null || true
  grep -q '^en_US.UTF-8' "$TARGET/etc/locale.gen" || echo 'en_US.UTF-8 UTF-8' >>"$TARGET/etc/locale.gen"
  arch-chroot "$TARGET" locale-gen >/dev/null
  echo 'LANG=en_US.UTF-8' >"$TARGET/etc/locale.conf"
  cp /etc/vconsole.conf "$TARGET/etc/vconsole.conf"
  echo "$HOSTNAME" >"$TARGET/etc/hostname"
  ln -sf /usr/share/zoneinfo/Asia/Kolkata "$TARGET/etc/localtime"
  printf '127.0.0.1 localhost\n::1 localhost\n127.0.1.1 %s\n' "$HOSTNAME" >"$TARGET/etc/hosts"
  printf '[zram0]\nzram-size = min(ram / 2, 8192)\ncompression-algorithm = zstd\n' >"$TARGET/etc/systemd/zram-generator.conf"
  cat >"$TARGET/etc/mkinitcpio.conf" <<'EOF'
MODULES=(nvme btrfs dm-crypt amdgpu)
BINARIES=()
FILES=()
HOOKS=(base systemd autodetect microcode modconf kms keyboard sd-vconsole block sd-encrypt filesystems fsck)
COMPRESSION="zstd"
EOF
  # Standard kernel presets (their images land in this subvolume's own /boot, not the ESP).
  # pacstrap's run of this hook failed mid-bootstrap; run it once now, which also proves it works.
  local k
  for k in "$TARGET"/usr/lib/modules/*/vmlinuz; do
    echo "${k#"$TARGET"/}" | arch-chroot "$TARGET" /usr/share/libalpm/scripts/mkinitcpio install
  done
  # Same user, same uid/gid, same password hash, same groups as on Omarchy. Home is @home: no -m.
  local pw; pw=$(getent shadow "$USER_NAME" | cut -d: -f2)
  if ! arch-chroot "$TARGET" id "$USER_NAME" >/dev/null 2>&1; then
    arch-chroot "$TARGET" useradd -M -u "$USER_UID" -U -G wheel -s /usr/bin/zsh "$USER_NAME"
  fi
  arch-chroot "$TARGET" usermod -p "$pw" "$USER_NAME"
  printf '%%wheel ALL=(ALL:ALL) ALL\n' >"$TARGET/etc/sudoers.d/wheel"; chmod 440 "$TARGET/etc/sudoers.d/wheel"
  arch-chroot "$TARGET" passwd -l root >/dev/null
  # Network: the same saved Wi-Fi profiles as Omarchy (NetworkManager), DNS via resolved.
  if [[ -d /etc/NetworkManager/system-connections ]]; then
    mkdir -p "$TARGET/etc/NetworkManager/system-connections"
    cp -a /etc/NetworkManager/system-connections/. "$TARGET/etc/NetworkManager/system-connections/"
    chmod 700 "$TARGET/etc/NetworkManager/system-connections"
  fi
  ln -sf /run/systemd/resolve/stub-resolv.conf "$TARGET/etc/resolv.conf"
  arch-chroot "$TARGET" systemctl enable NetworkManager systemd-resolved bluetooth systemd-timesyncd fstrim.timer >/dev/null 2>&1
  # No desktop autostart yet: first boot is a text console (see the header).
  # Omarchy put mise's tools on PATH from /usr/share/omarchy; CachyOS lacks it, and pi needs node.
  cat >"$TARGET/etc/profile.d/home-tools.sh" <<'EOF'
# Omarchy put mise tools on PATH from /usr/share/omarchy, which CachyOS lacks. Node is needed by pi.
for d in "$HOME/.local/share/mise/installs/node/latest/bin" "$HOME/.local/share/mise/shims" "$HOME/.npm-global/bin"; do
  [ -d "$d" ] && case ":$PATH:" in *":$d:"*) ;; *) PATH="$d:$PATH" ;; esac
done
export PATH
EOF

  log "5/7 kernel command line and UKI"
  cat >"$TARGET/etc/kernel/cmdline" <<EOF
rd.luks.name=$LUKS_UUID=$MAPPER rd.luks.options=discard root=/dev/mapper/$MAPPER rootflags=subvol=$SUBVOL rootfstype=btrfs rw zswap.enabled=0 rtc_cmos.use_acpi_alarm=1 quiet loglevel=3
EOF
  local kver; kver=$(ls "$TARGET/usr/lib/modules" | grep cachyos | sort -V | tail -1)
  [[ -n $kver ]] || die "No cachyos kernel in the target."
  arch-chroot "$TARGET" mkinitcpio -k "$kver" -U "/root/$UKI_NAME" \
    --cmdline /etc/kernel/cmdline \
    --kernelimage "/usr/lib/modules/$kver/vmlinuz" \
    --uefistub /usr/lib/systemd/boot/efi/linuxx64.efi.stub >/dev/null
  [[ -s $TARGET/root/$UKI_NAME ]] || die "UKI was not built."

  log "6/7 copy the UKI to the ESP (new file; Omarchy's files untouched)"
  local tmp="$ESP/EFI/Linux/.$UKI_NAME.new"
  install -m 0644 "$TARGET/root/$UKI_NAME" "$tmp"; sync -f "$tmp"
  mv "$tmp" "$ESP/EFI/Linux/$UKI_NAME"; sync
  # Rebuild script for later kernel updates inside CachyOS.
  cat >"$TARGET/usr/local/bin/rebuild-uki" <<EOF
#!/usr/bin/env bash
# Rebuild CachyOS's UKI after a kernel update and copy it to the ESP.
set -euo pipefail
kver=\$(ls /usr/lib/modules | grep cachyos | sort -V | tail -1)
mkinitcpio -k "\$kver" -U /root/$UKI_NAME --cmdline /etc/kernel/cmdline \\
  --kernelimage "/usr/lib/modules/\$kver/vmlinuz" --uefistub /usr/lib/systemd/boot/efi/linuxx64.efi.stub
# The firmware's fallback loader (EFI/BOOT/BOOTX64.EFI) follows along if it is a copy of this UKI.
fallback=/efi/EFI/BOOT/BOOTX64.EFI
follow=0; cmp -s /efi/EFI/Linux/$UKI_NAME "\$fallback" && follow=1
install -m0644 /root/$UKI_NAME /efi/EFI/Linux/.$UKI_NAME.new && sync && mv /efi/EFI/Linux/.$UKI_NAME.new /efi/EFI/Linux/$UKI_NAME && sync
if (( follow )); then
  install -m0644 /root/$UKI_NAME "\$fallback.new" && sync && mv "\$fallback.new" "\$fallback" && sync
fi
echo "UKI rebuilt for \$kver"
EOF
  chmod 755 "$TARGET/usr/local/bin/rebuild-uki"
  mkdir -p "$TARGET/etc/pacman.d/hooks"
  cat >"$TARGET/etc/pacman.d/hooks/95-rebuild-uki.hook" <<'EOF'
[Trigger]
Operation = Install
Operation = Upgrade
Type = Package
Target = linux-cachyos
Target = linux-firmware
Target = amd-ucode

[Action]
Description = Rebuilding the CachyOS UKI on the ESP
When = PostTransaction
Exec = /usr/local/bin/rebuild-uki
EOF

  log "7/7 UEFI entry"
  local order_before; order_before=$(efibootmgr | awk -F: '/^BootOrder:/{gsub(/^ /,"",$2);print $2}')
  # Capture efibootmgr output first: grep -q / awk exit close the pipe early, which pipefail
  # turns into a failure (exit 141).
  local efi; efi=$(efibootmgr)
  if ! grep -qF "$LABEL" <<<"$efi"; then
    efibootmgr --create-only --disk "$DISK" --part "$ESP_PART" --label "$LABEL" --loader "\\EFI\\Linux\\$UKI_NAME" >/dev/null
  fi
  local order_after; order_after=$(efibootmgr | awk -F: '/^BootOrder:/{gsub(/^ /,"",$2);print $2}')
  [[ $order_before == "$order_after" ]] || die "BootOrder changed unexpectedly: $order_before -> $order_after"
  efi=$(efibootmgr)
  local entry; entry=$(awk -v l="$LABEL" 'index($0,l){x=$1;sub(/^Boot/,"",x);sub(/\*.*/,"",x);print x;exit}' <<<"$efi")
  [[ $entry =~ ^[0-9A-Fa-f]{4}$ ]] || die "Could not find the '$LABEL' UEFI entry."

  mkdir -p "$(dirname "$STATE")"
  cat >"$STATE" <<EOF
INSTALLED_AT=$(date -Is)
SUBVOL=$SUBVOL
KERNEL=$kver
REPO_TIER=$tier
UKI=$ESP/EFI/Linux/$UKI_NAME
UEFI_ENTRY=Boot$entry
EOF
  log "Done. CachyOS ($kver, $tier repos) is in $SUBVOL with UEFI entry Boot$entry '$LABEL'."
  echo "Boot it once with:  sudo efibootmgr --bootnext $entry && systemctl reboot"
  echo "Or pick '$LABEL' in the firmware boot menu (F12). Omarchy stays the default."
}

case ${1:-} in
  plan) plan ;;
  status) status ;;
  install) do_install ;;
  *) sed -n 2,13p "$0"; exit 2 ;;
esac
