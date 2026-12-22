#!/bin/bash
# Add an 8 GB swapfile on disk as overflow behind zram.
#
# Why: zram is compressed RAM, so once RAM is full there is nowhere left to go, and
# systemd-oomd kills the program with the most swap at 90% swap use. On 22 Dec that
# killed Popcorn-Time mid-film when a hazard_pred training run took 7.6 GB. A disk
# swapfile, used only after zram fills (lower priority), leaves room before oomd acts.
#
# Where: its own subvolume @swap at the top of the btrfs, beside @cachyos and @home,
# mounted on /swap, so snapshots of / never include it. It sits inside the LUKS volume,
# so swapped memory is encrypted like everything else.
#
# Re-runnable: each step checks first. Run as root:  sudo bash add-disk-swap.sh
set -euo pipefail

SIZE=${SIZE:-8g}
FS_UUID=2bb2ebda-1a61-42f5-b9a9-4e11a17c9cbc
DEV=/dev/disk/by-uuid/$FS_UUID
SUBVOL=@swap
MNT=/swap
FILE=$MNT/swapfile
PRIO=10   # zram0 has 100: the kernel fills zram first
OPTS="rw,noatime,ssd,space_cache=v2,subvol=/$SUBVOL"   # no compress: a swapfile can't be

say() { echo "== $*"; }

[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }
[ -e "$DEV" ] || { echo "no filesystem $FS_UUID"; exit 1; }

# 1. the subvolume, made from the filesystem's top level
TOP=$(mktemp -d /tmp/btrfs-top.XXXX)
mount -o subvolid=5 "$DEV" "$TOP"
trap 'umount "$TOP" && rmdir "$TOP"' EXIT
if [ -d "$TOP/$SUBVOL" ]; then
    say "subvolume $SUBVOL exists"
else
    btrfs subvolume create "$TOP/$SUBVOL"
fi

# 2. mount it on /swap, now and at boot
mkdir -p "$MNT"
if ! grep -q "subvol=/$SUBVOL[ ,]" /etc/fstab; then
    printf 'UUID=%s  %s  btrfs  %s  0 0\n' "$FS_UUID" "$MNT" "$OPTS" >> /etc/fstab
    say "fstab: added $MNT"
fi
systemctl daemon-reload
mountpoint -q "$MNT" || mount "$MNT"

# 3. the swapfile (mkswapfile: no copy-on-write, no compression, fully allocated)
if [ -f "$FILE" ]; then
    say "$FILE exists"
else
    btrfs filesystem mkswapfile --size "$SIZE" "$FILE"
fi

# 4. use it, now and at boot
if ! grep -q "^$FILE " /etc/fstab; then
    printf '%s  none  swap  defaults,pri=%s  0 0\n' "$FILE" "$PRIO" >> /etc/fstab
    say "fstab: added the swapfile"
    systemctl daemon-reload
fi
active=$(swapon --show=NAME --noheadings)
if grep -qx "$FILE" <<<"$active"; then
    say "$FILE already in use"
else
    swapon --priority "$PRIO" "$FILE"
fi

swapon --show
