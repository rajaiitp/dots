-- Omarchy's default key layout, on Noctalia and plain apps. bindings.lua and
-- workspaces.lua load after this and override it, as they overrode Omarchy's defaults.

local n = o.noctalia

-- Applications
o.bind("SUPER + RETURN", "Terminal", { launch = "ghostty" })
o.bind("SUPER + CTRL + RETURN", "Herdr", { omarchy = "terminal-herdr" })
o.bind("SUPER + SHIFT + RETURN", "Browser", { omarchy = "browser" })
o.bind("SUPER + SHIFT + B", "Browser", { omarchy = "browser" })
o.bind("SUPER + SHIFT + ALT + B", "Browser (private)", { omarchy = "browser --private" })
o.bind("SUPER + SHIFT + F", "File manager", { omarchy = "files" })
o.bind("SUPER + SHIFT + N", "Editor", { omarchy = "editor" })
o.bind("SUPER + SHIFT + T", "Activity", { tui = "btop" })

-- Shell (Noctalia)
o.bind("SUPER + SPACE", "Launcher", n .. "panel-toggle launcher")
o.bind("SUPER + ALT + SPACE", "Launcher", n .. "panel-toggle launcher")
o.bind("SUPER + ESCAPE", "Session menu", n .. "panel-toggle session")
o.bind("XF86PowerOff", "Session menu", n .. "panel-toggle session", { locked = true })
o.bind("SUPER + CTRL + L", "Lock", n .. "session lock")
o.bind("SUPER + CTRL + A", "Audio", n .. "panel-toggle control-center audio")
o.bind("SUPER + CTRL + B", "Bluetooth", n .. "panel-toggle control-center bluetooth")
o.bind("SUPER + CTRL + N", "Network", n .. "panel-toggle control-center network")
o.bind("SUPER + CTRL + V", "Clipboard history", n .. "panel-toggle clipboard")
o.bind("SUPER + CTRL + E", "Emoji", n .. "panel-toggle launcher /emo")
o.bind("SUPER + CTRL + W", "Wallpaper", n .. "panel-toggle wallpaper")
o.bind("SUPER + CTRL + SPACE", "Wallpaper", n .. "panel-toggle wallpaper")
o.bind("SUPER + CTRL + I", "Keep awake on/off (caffeine)", n .. "caffeine-toggle")
o.bind("SUPER + CTRL + S", "Noctalia settings", n .. "settings-toggle")
o.bind("SUPER + SHIFT + SPACE", "Toggle bar", n .. "bar-toggle")

-- Notifications
o.bind("SUPER + comma", "Act on latest notification", n .. "notification-invoke-latest")
o.bind("SUPER + SHIFT + comma", "Dismiss all notifications", n .. "notification-clear-active")
o.bind("SUPER + SHIFT + ALT + comma", "Notification history", n .. "panel-toggle control-center notifications")
o.bind("SUPER + CTRL + ALT + comma", "Do not disturb on/off", n .. "notification-dnd-toggle")

-- Screenshots and colour picker
o.bind("PRINT", "Screenshot region", n .. "screenshot-region")
o.bind("SUPER + CTRL + ALT + C", "Screenshot screen", n .. "screenshot-fullscreen")
o.bind("SUPER + PRINT", "Color picker", n .. "color-pick")

-- Windows
o.bind("SUPER + W", "Close window", hl.dsp.window.close())
o.bind("SUPER + Q", "Close window", hl.dsp.window.close())
o.bind("SUPER + J", "Toggle window split", hl.dsp.layout("togglesplit"))
o.bind("SUPER + T", "Toggle window floating/tiling", hl.dsp.window.float({ action = "toggle" }))
o.bind("SUPER + F", "Full screen", hl.dsp.window.fullscreen({ mode = "fullscreen" }))
o.bind("SUPER + ALT + F", "Full width", hl.dsp.window.fullscreen({ mode = "maximized" }))
o.bind("SUPER + LEFT", "Focus on left window", hl.dsp.focus({ direction = "l" }))
o.bind("SUPER + RIGHT", "Focus on right window", hl.dsp.focus({ direction = "r" }))
o.bind("SUPER + UP", "Focus on above window", hl.dsp.focus({ direction = "u" }))
o.bind("SUPER + DOWN", "Focus on below window", hl.dsp.focus({ direction = "d" }))
o.bind("SUPER + SHIFT + LEFT", "Swap window to the left", hl.dsp.window.swap({ direction = "l" }))
o.bind("SUPER + SHIFT + RIGHT", "Swap window to the right", hl.dsp.window.swap({ direction = "r" }))
o.bind("SUPER + SHIFT + UP", "Swap window up", hl.dsp.window.swap({ direction = "u" }))
o.bind("SUPER + SHIFT + DOWN", "Swap window down", hl.dsp.window.swap({ direction = "d" }))
o.bind("ALT + TAB", "Focus on next window", hl.dsp.window.cycle_next())
o.bind("ALT + SHIFT + TAB", "Focus on previous window", hl.dsp.window.cycle_next({ next = false }))
o.bind("CTRL + ALT + TAB", "Focus on next monitor", hl.dsp.focus({ monitor = "+1" }))
o.bind("CTRL + ALT + SHIFT + TAB", "Focus on previous monitor", hl.dsp.focus({ monitor = "-1" }))
o.bind("SUPER + code:20", "Expand window left", hl.dsp.window.resize({ x = -100, y = 0, relative = true }))
o.bind("SUPER + code:21", "Shrink window left", hl.dsp.window.resize({ x = 100, y = 0, relative = true }))
o.bind("SUPER + SHIFT + code:20", "Shrink window up", hl.dsp.window.resize({ x = 0, y = -100, relative = true }))
o.bind("SUPER + SHIFT + code:21", "Expand window down", hl.dsp.window.resize({ x = 0, y = 100, relative = true }))
o.bind("SUPER + mouse:272", "Move window", hl.dsp.window.drag(), { mouse = true })
o.bind("SUPER + mouse:273", "Resize window", hl.dsp.window.resize(), { mouse = true })

-- Groups
o.bind("SUPER + G", "Toggle window grouping", hl.dsp.group.toggle())
o.bind("SUPER + ALT + G", "Move active window out of group", hl.dsp.window.move({ out_of_group = true }))
o.bind("SUPER + ALT + TAB", "Next window in group", hl.dsp.group.next())
o.bind("SUPER + ALT + SHIFT + TAB", "Previous window in group", hl.dsp.group.prev())

-- Workspaces (workspaces.lua replaces the number keys with its monitor-aware version)
for workspace = 1, 10 do
  local key = "code:" .. tostring(workspace + 9)
  o.bind("SUPER + " .. key, "Switch to workspace " .. workspace, hl.dsp.focus({ workspace = workspace }))
  o.bind("SUPER + SHIFT + " .. key, "Move window to workspace " .. workspace, hl.dsp.window.move({ workspace = workspace }))
  o.bind("SUPER + SHIFT + ALT + " .. key, "Move window silently to workspace " .. workspace,
    hl.dsp.window.move({ workspace = workspace, follow = false }))
end
o.bind("SUPER + S", "Toggle scratchpad", hl.dsp.workspace.toggle_special("scratchpad"))
o.bind("SUPER + ALT + S", "Move window to scratchpad", hl.dsp.window.move({ workspace = "special:scratchpad", follow = false }))
o.bind("SUPER + TAB", "Next workspace", hl.dsp.focus({ workspace = "m+1" }))
o.bind("SUPER + SHIFT + TAB", "Previous workspace", hl.dsp.focus({ workspace = "m-1" }))
o.bind("SUPER + CTRL + TAB", "Former workspace", hl.dsp.focus({ workspace = "previous_per_monitor" }))
o.bind("SUPER + mouse_down", "Scroll active workspace forward", hl.dsp.focus({ workspace = "m+1" }))
o.bind("SUPER + mouse_up", "Scroll active workspace backward", hl.dsp.focus({ workspace = "m-1" }))

-- Universal clipboard: Super+C/V/X send Ctrl (Ctrl+Shift in terminals). From Omarchy's clipboard.lua.
local function send_once(mods, key)
  return function()
    hl.dispatch(hl.dsp.send_key_state({ mods = mods, key = key, state = "down" }))
    hl.timer(function()
      hl.dispatch(hl.dsp.send_key_state({ mods = mods, key = key, state = "up" }))
    end, { timeout = 50, type = "oneshot" })
  end
end
local function in_terminal()
  local window = hl.get_active_window()
  for _, tag in ipairs(window and window.tags or {}) do
    if tag:gsub("%*$", "") == "terminal" then
      return true
    end
  end
  return false
end
local function universal(key)
  return function()
    send_once(in_terminal() and "CTRL SHIFT" or "CTRL", key)()
  end
end
o.bind("SUPER + A", "Select all", send_once("CTRL", "A"))
o.bind("SUPER + C", "Universal copy", universal("C"))
o.bind("SUPER + V", "Universal paste", universal("V"))
o.bind("SUPER + X", "Universal cut", send_once("CTRL", "X"))

-- Media and brightness, with Noctalia's on-screen display (bindings.lua swaps brightness
-- for its laptop-only script)
local locked_repeat = { locked = true, repeating = true }
o.bind("XF86AudioRaiseVolume", "Volume up", n .. "volume-up", locked_repeat)
o.bind("XF86AudioLowerVolume", "Volume down", n .. "volume-down", locked_repeat)
o.bind("XF86AudioMute", "Mute", n .. "volume-mute", { locked = true })
o.bind("XF86AudioMicMute", "Mute microphone", n .. "mic-mute", { locked = true })
o.bind("XF86MonBrightnessUp", "Brightness up", n .. "brightness-up", locked_repeat)
o.bind("XF86MonBrightnessDown", "Brightness down", n .. "brightness-down", locked_repeat)
o.bind("XF86AudioNext", "Next track", n .. "media next", { locked = true })
o.bind("XF86AudioPrev", "Previous track", n .. "media previous", { locked = true })
o.bind("XF86AudioPlay", "Play/pause", n .. "media toggle", { locked = true })
o.bind("XF86AudioPause", "Play/pause", n .. "media toggle", { locked = true })
