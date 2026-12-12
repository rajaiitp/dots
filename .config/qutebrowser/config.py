# qutebrowser: the Browser tab in the Herdr desktop app.
#
# Ctrl+Shift+B or the + menu in Herdr opens the Browser tab;
# ~/.local/bin/herdr-browser keeps this window exactly over it while the tab
# is shown (see ~/.config/hypr/herdr-browser.lua). `~/.config/qutebrowser/web-open
# URL` opens a page here from anywhere (Herdr mods, scripts, the terminal).
#
# One page at a time: no tabs (see "One page" below). Each Herdr space can
# have its own Browser tab: a window of this qutebrowser (herdr_windows.py).
#
# Look: Herdr's theme, light or dark and its colours (herdr_theme.py). Until
# Herdr's theme is known, the Omarchy theme's colours:
# ~/.config/omarchy/themed/qutebrowser.py.tpl is rendered on every Omarchy
# theme change and sourced below.

import os

config.load_autoconfig(False)

# --- Omarchy theme ---------------------------------------------------------
_theme = os.path.expanduser("~/.local/state/omarchy/current/theme/qutebrowser.py")
if os.path.exists(_theme):
    config.source(_theme)

c.fonts.default_family = "JetBrainsMono Nerd Font"
c.fonts.default_size = "11pt"
c.fonts.web.family.fixed = "JetBrainsMono Nerd Font"

# --- Behaviour -------------------------------------------------------------
c.auto_save.session = True            # the page and its history survive a restart
c.session.lazy_restore = True
c.tabs.last_close = "startpage"       # closing the page (xx, d, Ctrl+W) shows the start page
c.statusbar.show = "in-mode"          # status bar only in insert/command/... modes
c.scrolling.smooth = True
c.content.default_encoding = "utf-8"
# Commands sent from outside (web-open, qbctl, Herdr) never activate the
# window: Hyprland would then show the browser's hidden workspace as an
# overlay. Showing it is the Herdr Browser tab's job (herdr-browser), which
# sends pages as ":open URL" commands so they load in the one page.
c.new_instance_open_target = "tab-silent"
c.url.start_pages = ["https://www.google.com"]   # first page when the browser starts, and gh
c.url.default_page = "https://www.google.com"
c.url.searchengines = {
    "DEFAULT": "https://www.google.com/search?q={}",
    "ddg": "https://duckduckgo.com/?q={}",
    "g": "https://www.google.com/search?q={}",
    "gh": "https://github.com/search?q={}",
    "aur": "https://aur.archlinux.org/packages?K={}",
    "wiki": "https://wiki.archlinux.org/index.php?search={}",
    "yt": "https://www.youtube.com/results?search_query={}",
}

# Ad blocking: Brave's engine (python-adblock) plus the hosts list.
c.content.blocking.enabled = True
c.content.blocking.method = "both"

# Herdr's light/dark and colours; pages are told the scheme (prefers-color-scheme).
config.source("herdr_theme.py")
# A window per Herdr Browser tab: window numbers in titles, :herdr-open.
config.source("herdr_windows.py")
c.colors.webpage.darkmode.enabled = False   # True darkens sites that have no dark mode of their own

# Local services: don't bother with cookies prompts, allow notifications.
for _local in ("http://localhost:*", "http://127.0.0.1:*", "http://rajarchy:*"):
    config.set("content.notifications.enabled", True, _local)

# --- Keys ----------------------------------------------------------------
# Inside the browser these match Herdr's feel.
#
# Herdr's own shortcuts (keys.json), passed through to Herdr while the browser
# has the keyboard; see herdr_keys.py for what stays with the browser.
# Bindings below this line override it.
config.source("herdr_keys.py")
config.bind("<Ctrl-Shift-k>", "cmd-set-text -s :open", mode="normal")  # fuzzy "open"
config.bind("gh", "home")
config.bind("<Ctrl-r>", "reload")
config.bind("<Ctrl-Shift-r>", "reload -f")
config.bind("xx", "tab-close")
config.bind("XX", "undo")
config.bind("yy", "yank")                   # copy URL
config.bind("<Ctrl-Shift-c>", "yank selection", mode="caret")
config.bind("<Escape>", "mode-leave ;; jseval -q document.activeElement.blur()", mode="insert")

# Services, two keystrokes each: ,a audiobooks ,s audiobookshelf ,i immich
c.aliases["audiobooks"] = "open http://localhost:13380"
c.aliases["abs"] = "open http://localhost:13378"
c.aliases["immich"] = "open http://localhost:2283"
config.bind(",a", "audiobooks")
config.bind(",s", "abs")
config.bind(",i", "immich")

# Hand a page to Chrome when a site needs it (DRM video, a Chrome-only app).
c.aliases["chrome"] = "spawn --detach omarchy-launch-webapp {url}"
config.bind(",c", "chrome")

# --- One page ------------------------------------------------------------
# The Browser tab shows one page, no tab bar. Pages from outside (web-open,
# terminal links) load in it, and so do links that would open a new tab
# (greasemonkey/single-page.js). Back and Forward: H / L, Alt+Left / Alt+Right,
# the mouse's side buttons.
# Default keys that would open another tab or window open the page here
# instead, or do nothing; keys Herdr owns (herdr_keys.py) are left alone.
c.tabs.show = "never"
_same_page = {
    "O": "cmd-set-text -s :open", "<Ctrl-t>": "cmd-set-text -s :open", "ga": "home",
    "gO": "cmd-set-text :open {url:pretty}", "F": "hint all", ";b": "hint all", ";f": "hint all",
    ";O": "hint links fill :open {hint-url}", ";I": "hint images",
    "PP": "open -- {primary}", "Pp": "open -- {clipboard}",
    "B": "cmd-set-text -s :quickmark-load", "gB": "cmd-set-text -s :bookmark-load",
    "gU": "navigate up", "{{": "navigate prev", "}}": "navigate next",
    "th": "back", "tl": "forward", "U": "undo", "<Ctrl-Return>": "selection-follow",
}
_no_tabs = [
    "J", "K", "T", "D", "co", "gC", "gD", "gJ", "gK", "gm", "gt", "g0", "g^", "g$",
    "<Ctrl-PgUp>", "<Ctrl-PgDown>", "<Ctrl-Tab>", "<Ctrl-^>", "<Ctrl-p>", "<Alt-m>",
    *(f"<Alt-{n}>" for n in range(1, 10)),
    "xo", "xO", ";r", ";R", "<Ctrl-n>", "<Ctrl-Shift-n>",
    "wo", "wO", "wp", "wP", "wb", "wB", "wf", "wh", "wl",
]


def _herdr_keys():
    """The keys herdr_keys.py handed to Herdr, normalised like qutebrowser does."""
    try:
        from qutebrowser.keyinput import keyutils
        norm = lambda k: str(keyutils.KeySequence.parse(k))  # noqa: E731
    except Exception:
        norm = str
    bound = c.bindings.commands.get("normal", {})
    return norm, {norm(k) for k, v in bound.items() if v and v.startswith("spawn --detach herdr-app do ")}


_norm, _herdr = _herdr_keys()
for _key, _cmd in _same_page.items():
    if _norm(_key) not in _herdr:
        config.bind(_key, _cmd)
for _key in _no_tabs:
    if _norm(_key) not in _herdr:
        config.unbind(_key)
