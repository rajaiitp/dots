#!/usr/bin/env bash
# Remove Omarchy after the move to CachyOS (install-cachyos-subvol.sh). IRREVERSIBLE.
#
# Deletes: subvolume @ (Omarchy's root) with the subvolumes nested in it (swap file,
# snapper snapshots, portables, machines), the @factory subvolume, Omarchy's files on the
# boot partition (Limine, its boot images and their history, microcode, splash credential)
# and Limine's UEFI entry. If the firmware's fallback loader (EFI/BOOT/BOOTX64.EFI) is
# Limine, it becomes a copy of CachyOS's boot image.
#
# Never touches @home, @log, @pkg, @cachyos or the rescue partition. Archive Omarchy's
# /etc and /root first (done 21 Dec 2026: ~/omarchy-archive-20261221).
#
#   sudo ./remove-omarchy.sh plan    # show what would go; change nothing
#   sudo ./remove-omarchy.sh run     # do it
set -Eeuo pipefail
IFS=$'\n\t'

MAPPER=omarchy_root
TOP=/mnt/btrfs-top
ESP=/efi
UKI=$ESP/EFI/Linux/cachyos-linux.efi
OMARCHY_MACHINE_ID=61bdb4d22ff74645b108a8a249f2ccdd
ARCHIVE=/home/raja/omarchy-archive-20261221/omarchy-root-files.tar.zst
KEEP=(@home @log @pkg @cachyos)

die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '\n==> %s\n' "$*"; }

preflight() {
  [[ $EUID -eq 0 ]] || die "Run with sudo."
  [[ $(findmnt -no OPTIONS / | tr , '\n' | grep '^subvol=') == 'subvol=/@cachyos' ]] || die "Not running on CachyOS."
  [[ $(findmnt -no OPTIONS /home | tr , '\n' | grep '^subvol=') == 'subvol=/@home' ]] || die "/home is not @home."
  [[ $(findmnt -no TARGET "$ESP") == "$ESP" && -s $UKI ]] || die "ESP not at $ESP or CachyOS boot image missing."
  [[ $(cat /etc/machine-id) != "$OMARCHY_MACHINE_ID" ]] || die "This system has Omarchy's machine id."
  [[ -s $ARCHIVE ]] || die "Archive $ARCHIVE missing."
  local swaps; swaps=$(swapon --show=NAME --noheadings)
  ! grep -q '^/swap' <<<"$swaps" || die "Omarchy's swap file is in use."
}

mount_top() {
  mkdir -p "$TOP"
  mountpoint -q "$TOP" || mount -o subvolid=5 "/dev/mapper/$MAPPER" "$TOP"
}

# Subvolumes to delete, deepest first, so nested ones go before their parents.
doomed() {
  btrfs subvolume list "$TOP" | awk '{print $NF}' |
    awk '$0 == "@" || $0 == "@factory" || index($0, "@/") == 1' |
    awk -F/ '{print NF "\t" $0}' | sort -rn | cut -f2
}

esp_items() {
  printf '%s\n' \
    "$ESP/EFI/limine" "$ESP/limine.conf" "$ESP/limine.conf.old" \
    "$ESP/EFI/Linux/omarchy_linux.efi" "$ESP/EFI/Linux/omarchy_linux-omarchy.efi" \
    "$ESP/$OMARCHY_MACHINE_ID" "$ESP/amd-ucode.img" \
    "$ESP/loader/credentials/omarchy-splash.cred" \
    "$ESP/loader/credentials/nvpcr-anchor.$OMARCHY_MACHINE_ID.cred"
}

fallback_is_limine() {
  local f=$ESP/EFI/BOOT/BOOTX64.EFI
  [[ -f $f ]] && { cmp -s "$f" "$ESP/EFI/limine/limine_x64.efi" || cmp -s "$f" "$ESP/EFI/limine/limine_x64.bak"; }
}

limine_entry() {
  local efi; efi=$(efibootmgr)
  awk '/\* Limine\t/{x=$1; sub(/^Boot/,"",x); sub(/\*.*/,"",x); print x; exit}' <<<"$efi"
}

check_keep() {
  # Capture first: grep -q stops reading early, which pipefail would turn into a failure.
  local list all; list=$(doomed); all=$(btrfs subvolume list "$TOP" | awk '{print $NF}')
  for k in "${KEEP[@]}"; do
    ! grep -qx "$k" <<<"$list" || die "Refusing: $k is in the delete list."
    grep -qx "$k" <<<"$all" || die "Expected subvolume $k is missing."
  done
}

plan() {
  preflight; mount_top; trap 'umount "$TOP"' EXIT; check_keep
  echo "Subvolumes to delete (deepest first):"; doomed | sed 's/^/  /'
  echo "Boot-partition items to delete:"; esp_items | while read -r p; do [[ -e $p ]] && echo "  $p ($(du -sh "$p" | cut -f1))"; done
  echo "Fallback loader is Limine: $(fallback_is_limine && echo "yes, will become a copy of CachyOS's boot image" || echo no)"
  echo "UEFI entry to delete: Boot$(limine_entry) Limine"
  echo "Kept: ${KEEP[*]}, the rescue partition and its entry."
}

run() {
  preflight; mount_top; trap 'umount "$TOP"' EXIT; check_keep
  local before; before=$(df -B1G --output=avail / | tail -1 | tr -d ' ')

  log "Firmware fallback loader"
  if fallback_is_limine; then
    install -m0644 "$UKI" "$ESP/EFI/BOOT/.BOOTX64.EFI.new" && sync
    mv "$ESP/EFI/BOOT/.BOOTX64.EFI.new" "$ESP/EFI/BOOT/BOOTX64.EFI" && sync
    echo "BOOTX64.EFI is now CachyOS's boot image."
  fi

  log "UEFI entry"
  local entry; entry=$(limine_entry)
  [[ -n $entry ]] && efibootmgr -q -b "$entry" -B && echo "Deleted Boot$entry (Limine)."

  log "Boot partition"
  esp_items | while read -r p; do
    [[ -e $p ]] && rm -rf -- "$p" && echo "removed $p"
  done
  sync

  log "Subvolumes"
  doomed | while read -r sv; do
    btrfs subvolume delete "$TOP/$sv" >/dev/null && echo "deleted $sv"
  done
  btrfs subvolume sync "$TOP" >/dev/null 2>&1 || true

  log "Result"
  btrfs subvolume list "$TOP" | awk '{print "  " $NF}'
  efibootmgr | grep -E '^Boot(Order|[0-9A-F]{4}\*)' | head -6
  echo "Free space: ${before} GB before, $(df -B1G --output=avail / | tail -1 | tr -d ' ') GB now."
}

case ${1:-} in
  plan) plan ;;
  run) run ;;
  *) sed -n 2,15p "$0"; exit 2 ;;
esac
