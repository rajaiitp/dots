# Omarchy's gruvbox theme for qutebrowser, as Omarchy rendered it (copied 21 Dec 2026).
# The colours until Herdr's theme is known (herdr_theme.py).

# Rendered by Omarchy on every theme change from
# ~/.config/omarchy/themed/qutebrowser.py.tpl into
# ~/.local/state/omarchy/current/theme/qutebrowser.py, and sourced by
# ~/.config/qutebrowser/config.py. Don't edit the rendered copy.

bg = "#282828"
bg_dark = "#1e1e1e"
bg_light = "#3c3836"
fg = "#d4be98"
fg_dim = "#7c6f64"
fg_light = "#bdae93"
accent = "#7daea3"
selection = "#504945"
muted = "#665c54"
red = "#ea6962"
yellow = "#d8a657"
green = "#a9b665"
cyan = "#89b482"
blue = "#7daea3"
magenta = "#d3869b"

# Completion (the :open list)
c.colors.completion.fg = fg
c.colors.completion.odd.bg = bg
c.colors.completion.even.bg = bg
c.colors.completion.category.fg = accent
c.colors.completion.category.bg = bg_dark
c.colors.completion.category.border.top = bg_dark
c.colors.completion.category.border.bottom = bg_dark
c.colors.completion.item.selected.fg = fg
c.colors.completion.item.selected.bg = selection
c.colors.completion.item.selected.border.top = selection
c.colors.completion.item.selected.border.bottom = selection
c.colors.completion.item.selected.match.fg = accent
c.colors.completion.match.fg = accent
c.colors.completion.scrollbar.fg = muted
c.colors.completion.scrollbar.bg = bg

# Context menu, downloads, errors
c.colors.contextmenu.menu.bg = bg
c.colors.contextmenu.menu.fg = fg
c.colors.contextmenu.selected.bg = selection
c.colors.contextmenu.selected.fg = fg
c.colors.downloads.bar.bg = bg
c.colors.downloads.start.bg = blue
c.colors.downloads.start.fg = bg
c.colors.downloads.stop.bg = green
c.colors.downloads.stop.fg = bg
c.colors.downloads.error.bg = red
c.colors.downloads.error.fg = bg

# Hints (the letters on links after pressing f)
c.colors.hints.bg = yellow
c.colors.hints.fg = bg
c.colors.hints.match.fg = red
c.hints.border = "1px solid " + bg_dark

# Key hint popup, messages, prompts
c.colors.keyhint.bg = bg_dark
c.colors.keyhint.fg = fg
c.colors.keyhint.suffix.fg = accent
c.colors.messages.error.bg = red
c.colors.messages.error.fg = bg
c.colors.messages.error.border = red
c.colors.messages.warning.bg = yellow
c.colors.messages.warning.fg = bg
c.colors.messages.warning.border = yellow
c.colors.messages.info.bg = bg_dark
c.colors.messages.info.fg = fg
c.colors.messages.info.border = bg_dark
c.colors.prompts.bg = bg_dark
c.colors.prompts.fg = fg
c.colors.prompts.border = "1px solid " + muted
c.colors.prompts.selected.bg = selection
c.colors.prompts.selected.fg = fg

# Status bar
c.colors.statusbar.normal.bg = bg
c.colors.statusbar.normal.fg = fg
c.colors.statusbar.insert.bg = green
c.colors.statusbar.insert.fg = bg
c.colors.statusbar.passthrough.bg = blue
c.colors.statusbar.passthrough.fg = bg
c.colors.statusbar.command.bg = bg_dark
c.colors.statusbar.command.fg = fg
c.colors.statusbar.caret.bg = magenta
c.colors.statusbar.caret.fg = bg
c.colors.statusbar.caret.selection.bg = magenta
c.colors.statusbar.caret.selection.fg = bg
c.colors.statusbar.private.bg = bg_light
c.colors.statusbar.private.fg = fg
c.colors.statusbar.command.private.bg = bg_light
c.colors.statusbar.command.private.fg = fg
c.colors.statusbar.progress.bg = accent
c.colors.statusbar.url.fg = fg
c.colors.statusbar.url.error.fg = red
c.colors.statusbar.url.hover.fg = cyan
c.colors.statusbar.url.success.http.fg = fg
c.colors.statusbar.url.success.https.fg = green
c.colors.statusbar.url.warn.fg = yellow

# Tabs
c.colors.tabs.bar.bg = bg_dark
c.colors.tabs.odd.bg = bg_dark
c.colors.tabs.even.bg = bg_dark
c.colors.tabs.odd.fg = fg_dim
c.colors.tabs.even.fg = fg_dim
c.colors.tabs.selected.odd.bg = bg
c.colors.tabs.selected.even.bg = bg
c.colors.tabs.selected.odd.fg = fg
c.colors.tabs.selected.even.fg = fg
c.colors.tabs.indicator.start = blue
c.colors.tabs.indicator.stop = green
c.colors.tabs.indicator.error = red
c.colors.tabs.pinned.odd.bg = bg_light
c.colors.tabs.pinned.even.bg = bg_light
c.colors.tabs.pinned.selected.odd.bg = bg
c.colors.tabs.pinned.selected.even.bg = bg

# The blank page and the window behind pages while they load
c.colors.webpage.bg = bg
