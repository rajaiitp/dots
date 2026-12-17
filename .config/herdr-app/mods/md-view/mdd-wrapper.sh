#!/bin/bash
# mddog (local build, see ~/.config/herdr-app/mods/md-view/main.js).
#
# Inside Herdr (HC_TERMINAL_ID is set in every herdr-core terminal) this wrapper does two things:
#
# 1. Waits until the Herdr window shows this terminal. Images are drawn by the window, so a
#    terminal with no window view never answers mddog's Kitty graphics check and mddog quits with
#    "this terminal can't show images". That happens after a reboot: herdr-core starts first and
#    re-runs every kept mddog tab before the window opens. Only the interactive viewer waits;
#    --render, --headless, --help and --version run at once.
# 2. Sets TERM_PROGRAM=herdr. herdr-core says it is Ghostty, so mddog would use its Ghostty path:
#    every selection or hover change deletes and re-sends the whole page image (flicker while
#    highlighting) and ~300 MB of images stay in the window. Herdr mode re-sends only the changed
#    strip and caps images at 56 MB.
#
# exec -a keeps this wrapper's name as argv[0], so the resume command mddog reports to Herdr (used
# to bring the tab back after a reboot) runs the wrapper again, not the bare binary.

bin=/home/raja/.local/opt/mddog-1.15.2-zoom-themes/mdd

shown() {
    timeout 3 herdr-app ls 2>/dev/null | grep -q "\"terminal\": \"$HC_TERMINAL_ID\""
}

if [ -n "${HC_TERMINAL_ID:-}" ]; then
    export TERM_PROGRAM=herdr
    interactive=1
    for a in "$@"; do
        case "$a" in --render|--headless|--webp|-h|--help|-V|--version) interactive= ;; esac
    done
    if [ -n "$interactive" ] && [ -t 1 ] && ! shown; then
        printf 'Waiting for the Herdr window to show this tab…\n'
        until shown; do sleep 1; done
        sleep 1 # let the view attach before mddog asks it about images
        printf '\033[H\033[2J'
    fi
fi

exec -a "$0" "$bin" "$@"
