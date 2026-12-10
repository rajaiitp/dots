# qutebrowser: the Browser tab in the Herdr desktop app.
#
# Ctrl+Shift+B or the + menu in Herdr opens the Browser tab;
# ~/.local/bin/herdr-browser keeps this window exactly over it while the tab
# is shown (see ~/.config/hypr/herdr-browser.lua). `~/.config/qutebrowser/web-open
# URL` opens a page here from anywhere (Herdr mods, scripts, the terminal).
#
# Colours follow the Omarchy theme: ~/.config/omarchy/themed/qutebrowser.py.tpl
# is rendered on every theme change and sourced below.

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
c.auto_save.session = True            # tabs survive a restart
c.session.lazy_restore = True         # restored tabs load when first shown
c.tabs.show = "multiple"              # tab bar only with 2+ tabs
c.tabs.position = "top"
c.tabs.last_close = "startpage"       # closing the last tab keeps the window
c.statusbar.show = "in-mode"          # status bar only in insert/command/... modes
c.scrolling.smooth = True
c.content.default_encoding = "utf-8"
# Commands and links sent from outside (web-open, qbctl, Herdr) never activate
# the window: Hyprland would then show the browser's hidden workspace as an
# overlay. Showing it is the Herdr Browser tab's job (herdr-browser).
c.new_instance_open_target = "tab-silent"
c.url.start_pages = ["https://www.google.com"]   # first page when the browser starts, and Ctrl+H / gh
c.url.default_page = "https://www.google.com"    # new empty tabs (Ctrl+T)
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

# Dark pages where sites don't offer their own dark mode.
c.colors.webpage.preferred_color_scheme = "dark"
c.colors.webpage.darkmode.enabled = False   # flip to True for forced dark mode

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
config.bind("<Ctrl-Shift-k>", "set-cmd-text -s :open -t", mode="normal")  # fuzzy "open"
config.bind("J", "tab-prev")
config.bind("K", "tab-next")
config.bind("gh", "home")
config.bind("<Ctrl-r>", "reload")
config.bind("<Ctrl-Shift-r>", "reload -f")
config.bind("xx", "tab-close")
config.bind("XX", "undo")
config.bind("yy", "yank")                   # copy URL
config.bind("<Ctrl-Shift-c>", "yank selection", mode="caret")
config.bind("<Escape>", "mode-leave ;; jseval -q document.activeElement.blur()", mode="insert")

# Services, two keystrokes each: ,a audiobooks ,s audiobookshelf ,i immich
c.aliases["audiobooks"] = "open -t http://localhost:13380"
c.aliases["abs"] = "open -t http://localhost:13378"
c.aliases["immich"] = "open -t http://localhost:2283"
config.bind(",a", "audiobooks")
config.bind(",s", "abs")
config.bind(",i", "immich")

# Hand a page to Chrome when a site needs it (DRM video, a Chrome-only app).
c.aliases["chrome"] = "spawn --detach omarchy-launch-webapp {url}"
config.bind(",c", "chrome")
