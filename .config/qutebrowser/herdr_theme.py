# Herdr's theme in the browser: light or dark, and Herdr's colours.
#
# The Browser tab sits inside the Herdr desktop app, so qutebrowser follows
# Herdr's look, not Omarchy's. The browser mod (~/.config/herdr-app/mods/browser)
# writes Herdr's current theme to ~/.local/state/herdr-browser/theme.json, and
# `herdr-browser theme` re-sources this file when it changes (and reloads the
# page when light/dark flips: pages pick up the scheme when they load).
#
# Colours: Omarchy's qutebrowser template (~/.config/omarchy/themed/
# qutebrowser.py.tpl, which maps theme colours onto qutebrowser's settings),
# filled with Herdr's palette instead of Omarchy's.
# Pages: told Herdr's scheme through prefers-color-scheme (sites with their own
# dark mode, the Quarto previews); colors.webpage.preferred_color_scheme stays
# "auto" so the scheme can change without a restart.
# Without theme.json (Herdr not running yet) Omarchy's colours stay (config.py
# sources them first) and pages follow the system's light/dark, which Omarchy
# sets with each theme.
#
# Sourced from config.py with config.source("herdr_theme.py").

import json
import os
import re
from pathlib import Path

_STATE = Path(os.environ.get("XDG_STATE_HOME", Path.home() / ".local/state"))
_THEME = _STATE / "herdr-browser/theme.json"
_TEMPLATE = Path.home() / ".config/omarchy/themed/qutebrowser.py.tpl"


def _herdr_theme():
    try:
        t = json.loads(_THEME.read_text())
        return bool(t["dark"]), dict(t["colors"])
    except (OSError, ValueError, KeyError, TypeError):
        return None, {}


def _apply_colors(colors):
    """Run Omarchy's template with Herdr's colours in place of Omarchy's names."""
    names = {
        "background": colors.get("background"),
        "dark_background": colors.get("chrome"),
        "lighter_background": colors.get("raised") or colors.get("surface"),
        "foreground": colors.get("foreground"),
        "dark_foreground": colors.get("dim"),
        "light_foreground": colors.get("muted"),
        "accent": colors.get("accent"),
        "selection": colors.get("selection"),  # solid; Herdr's "selected" is a see-through overlay
        "muted": colors.get("muted"),
        "red": colors.get("ansi1"),
        "green": colors.get("ansi2"),
        "yellow": colors.get("ansi3"),
        "blue": colors.get("ansi4"),
        "magenta": colors.get("ansi5"),
        "cyan": colors.get("ansi6"),
    }
    if not _TEMPLATE.exists() or not all(names.values()):
        return
    # Herdr writes #rrggbb (or #rrggbbaa: qutebrowser wants the alpha first).
    names = {k: re.sub(r"^#(\w{6})(\w{2})$", r"#\2\1", v) for k, v in names.items()}
    text = re.sub(r"\{\{\s*(\w+)\s*\}\}", lambda m: names.get(m.group(1), m.group(0)), _TEMPLATE.read_text())
    exec(compile(text, str(_TEMPLATE), "exec"), {"c": c, "config": config})  # noqa: F821


def _apply_scheme(dark):
    """prefers-color-scheme for pages (new loads; `herdr-browser theme` reloads the page).
    dark None: follow the system's light/dark."""
    from PyQt6.QtCore import Qt, QTimer
    from PyQt6.QtGui import QGuiApplication

    def apply():
        hints = QGuiApplication.styleHints()
        if dark is None:
            hints.unsetColorScheme()
        else:
            hints.setColorScheme(Qt.ColorScheme.Dark if dark else Qt.ColorScheme.Light)

    if QGuiApplication.instance() is None:
        QTimer.singleShot(0, apply)  # config.py runs before the application exists
    else:
        apply()


_dark, _colors = _herdr_theme()
if _dark is not None:
    _apply_colors(_colors)
c.colors.webpage.preferred_color_scheme = "auto"  # noqa: F821
try:
    _apply_scheme(_dark)
except Exception as e:  # never break the rest of the config over this
    from qutebrowser.api import message
    message.error(f"herdr_theme.py: light/dark not applied: {e}")
