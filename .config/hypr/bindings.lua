-- Keybindings migrated from the previous Hyprland configuration. Omarchy's
-- media, clipboard, workspace-number, and browser bindings already provide
-- the same functions and remain at their defaults.

-- Apps and capture.
hl.unbind("SUPER + RETURN")
o.bind("SUPER + RETURN", "Ghostty", { launch = "ghostty" })
o.bind("SUPER + D", "Apps menu", "omarchy-menu toggle apps")
o.bind("SUPER + E", "File manager", { omarchy = "nautilus" })
-- Super+B opens the default browser (Chrome) as a normal window, like Super+Shift+B.
-- It used to toggle the qutebrowser overlay (hypr/web.lua, now web.lua.bak.*).
o.rebind("SUPER + B", "Browser", { omarchy = "browser" })

hl.unbind("SUPER + P")
o.bind("SUPER + P", "Color picker", "pkill hyprpicker || hyprpicker -a")
o.bind("SUPER + SHIFT + V", "Audio", "omarchy-shell shell toggle omarchy.audio")
hl.unbind("SUPER + SHIFT + A")
-- Saves the selection to ~/Pictures/Screenshots and copies it; Esc in slurp cancels both.
o.bind("SUPER + SHIFT + A", "Screenshot selection (save + copy)",
  [[g=$(slurp) && d="$HOME/Pictures/Screenshots" && mkdir -p "$d" && f="$d/screenshot-$(date +%Y-%m-%d_%H-%M-%S).png" && grim -g "$g" "$f" && wl-copy --type image/png < "$f"]])

-- Window management.
hl.unbind("SUPER + Q")
o.bind("SUPER + Q", "Close window", hl.dsp.window.close())

hl.unbind("SUPER + SPACE")
o.bind("SUPER + SPACE", "Full screen", hl.dsp.window.fullscreen({ mode = "fullscreen" }))

hl.unbind("SUPER + SHIFT + F")
o.bind("SUPER + SHIFT + F", "Fake full screen", "hyprctl dispatch fullscreenstate 0 2")

hl.unbind("SUPER + SHIFT + SPACE")
o.bind("SUPER + SHIFT + SPACE", "Toggle floating", hl.dsp.window.float({ action = "toggle" }))

hl.unbind("SUPER + SHIFT + X")
o.bind("SUPER + SHIFT + X", "Kill window", "hyprctl kill")
o.bind("SUPER + SHIFT + Q", "Lock system", "omarchy system lock")

-- System actions.
hl.unbind("SUPER + CTRL + T")
o.bind("SUPER + CTRL + T", "Theme menu", "omarchy-menu toggle theme")

hl.unbind("SUPER + SHIFT + S")
o.bind("SUPER + SHIFT + S", "Suspend", "systemctl suspend")
o.bind("SUPER + SHIFT + R", "Reload Hyprland", "hyprctl reload")

-- Always target the laptop panel; minimum brightness powers it off.
local laptop_brightness = os.getenv("HOME") .. "/.config/hypr/scripts/laptop-brightness"
for _, key in ipairs({
  "XF86MonBrightnessUp",
  "XF86MonBrightnessDown",
  "SHIFT + XF86MonBrightnessUp",
  "SHIFT + XF86MonBrightnessDown",
  "ALT + XF86MonBrightnessUp",
  "ALT + XF86MonBrightnessDown",
}) do
  hl.unbind(key)
end

o.bind("XF86MonBrightnessUp", "Laptop brightness up", laptop_brightness .. " up", { locked = true, repeating = true })
o.bind("XF86MonBrightnessDown", "Laptop brightness down", laptop_brightness .. " down", { locked = true, repeating = true })
o.bind("SHIFT + XF86MonBrightnessUp", "Laptop brightness maximum", laptop_brightness .. " maximum", { locked = true, repeating = true })
o.bind("SHIFT + XF86MonBrightnessDown", "Laptop display off", laptop_brightness .. " minimum", { locked = true, repeating = true })
o.bind("ALT + XF86MonBrightnessUp", "Laptop brightness up precise", laptop_brightness .. " precise-up", { locked = true, repeating = true })
o.bind("ALT + XF86MonBrightnessDown", "Laptop brightness down precise", laptop_brightness .. " precise-down", { locked = true, repeating = true })

-- Workspace navigation and vim-style window navigation.
hl.unbind("SUPER + TAB")
o.bind("SUPER + TAB", "Former workspace", hl.dsp.focus({ workspace = "previous" }))

hl.unbind("SUPER + H")
hl.unbind("SUPER + J")
hl.unbind("SUPER + K")
hl.unbind("SUPER + L")
o.bind("SUPER + H", "Focus left", hl.dsp.focus({ direction = "l" }))
o.bind("SUPER + J", "Focus down", hl.dsp.focus({ direction = "d" }))
o.bind("SUPER + K", "Focus up", hl.dsp.focus({ direction = "u" }))
o.bind("SUPER + L", "Focus right", hl.dsp.focus({ direction = "r" }))
-- Tiling only: no key cycles workspaces into the scrolling or floating layouts
-- (Super+L was that before it became focus-right).
hl.unbind("SUPER + ALT + L")

o.bind("SUPER + SHIFT + H", "Resize window left", "hyprctl dispatch resizeactive -100 0")
o.bind("SUPER + SHIFT + J", "Resize window down", "hyprctl dispatch resizeactive 0 100")
o.bind("SUPER + SHIFT + K", "Resize window up", "hyprctl dispatch resizeactive 0 -100")
o.bind("SUPER + SHIFT + L", "Resize window right", "hyprctl dispatch resizeactive 100 0")

-- Mouse bindings: Shift+left drags a window; Super+left resizes it.
hl.unbind("SUPER + mouse:272")
o.bind("SHIFT + mouse:272", "Move window", hl.dsp.window.drag(), { mouse = true })
o.bind("SUPER + mouse:272", "Resize window", hl.dsp.window.resize(), { mouse = true })

-- Dictation keys from before Alt + Space and Right Alt became the defaults.
-- Remove these lines to give the keys back to applications.
if o.dictation_installed and o.dictation_installed() then
  o.rebind("SUPER + CTRL + X", "Toggle dictation", "omarchy-dictation toggle")
  o.bind_hold("F9", "Start dictation (push-to-talk)", "omarchy-dictation start", "Stop dictation (push-to-talk)", "omarchy-dictation stop")
end
