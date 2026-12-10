# Herdr's shortcuts inside the browser.
#
# qutebrowser sits over the Herdr desktop app's Browser tab, so while it has
# the keyboard Herdr's own keys would go to the page. This reads Herdr's
# ~/.config/herdr-app/keys.json (the "global" section) and binds each key here
# to run the same Herdr command (`herdr-app do ...`), so switching tabs,
# opening pickers or the palette works the same as from any other tab.
# Change keys.json and restart qutebrowser (or :config-source) to follow.
#
# Left to the browser, because they matter more there:
#   zoom (Ctrl +/-/=/0), Alt+1..9 (browser tabs by number; Herdr spaces stay
#   on Ctrl+Shift+PgUp/PgDn), pane movement (Alt+h/j/k/l, Alt+arrows: the
#   Browser tab is a single pane), and any key config.py binds explicitly
#   after sourcing this file (those win).
#
# Sourced from config.py with config.source("herdr_keys.py").

import json
import os
import re

_KEYS = os.path.expanduser(os.environ.get("HERDR_APP_HOME", "~/.config/herdr-app") + "/keys.json")
_SKIP_COMMANDS = {"app.zoom_in", "app.zoom_out", "app.zoom_reset", "space.select", "pane.go", "pane.swap"}
# A "command:value" shortcut passes value as the command's first argument.
_FIRST_ARG = {
    "space.select": "index", "tab.select": "index", "mod.open": "name", "layout.toggle": "id",
    "layout.switch": "name", "pane.go": "direction", "pane.swap": "direction", "pane.split": "direction",
}
_NAMES = {"pagedown": "PgDown", "pageup": "PgUp", "tab": "Tab", "up": "Up", "down": "Down",
          "left": "Left", "right": "Right", "enter": "Return", "escape": "Escape", "space": "Space",
          "backspace": "Backspace", "delete": "Delete", "home": "Home", "end": "End"}


def _qute_key(herdr_key):
    """'ctrl-shift-pagedown' -> '<Ctrl-Shift-PgDown>', 'ctrl--' -> '<Ctrl-->', 'f2' -> '<F2>'."""
    parts = herdr_key.split("-")
    key = parts.pop()
    if key == "" and parts:  # the key itself is "-"
        parts.pop()
        key = "-"
    mods = [{"ctrl": "Ctrl", "shift": "Shift", "alt": "Alt", "super": "Meta", "cmd": "Meta"}.get(m.lower(), m) for m in parts]
    if re.fullmatch(r"f\d{1,2}", key, re.I):
        key = key.upper()
    else:
        key = _NAMES.get(key.lower(), key)
    return "<" + "-".join(mods + [key]) + ">"


def _herdr_command(value):
    """keys.json value -> arguments for `herdr-app do`, or None to leave the key alone."""
    if isinstance(value, dict):
        name, args = value.get("command"), value.get("args") or {}
    elif isinstance(value, str):
        name, _, arg = value.partition(":")
        args = {_FIRST_ARG.get(name, "name"): arg} if arg else {}
    else:
        return None
    if not name or name in _SKIP_COMMANDS:
        return None
    out = [name]
    for k, v in args.items():
        v = json.dumps(v) if isinstance(v, (dict, list)) else str(v).lower() if isinstance(v, bool) else str(v)
        if re.search(r"\s", v):  # qutebrowser's :spawn splits on spaces
            return None
        out += [f"--{k}", v]
    return out


def bind_herdr_keys(config):
    try:
        with open(_KEYS, encoding="utf-8") as f:
            keys = json.load(f).get("global", {})
    except (OSError, ValueError):
        return 0
    bound = 0
    for herdr_key, value in keys.items():
        command = _herdr_command(value)
        if not command:
            continue
        config.bind(_qute_key(herdr_key), "spawn --detach herdr-app do " + " ".join(command))
        bound += 1
    return bound


bind_herdr_keys(config)  # noqa: F821 (config is qutebrowser's, in scope when sourced)
