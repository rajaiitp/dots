-- Environment, extra window rules and autostart for Hyprland on CachyOS.

-- Environment (CachyOS's uwsm/env, minus its kitty/firefox defaults).
hl.env("XCURSOR_THEME", "Bibata-Modern-Ice")
hl.env("XCURSOR_SIZE", "24")
hl.env("HYPRCURSOR_THEME", "Bibata-Modern-Ice")
hl.env("HYPRCURSOR_SIZE", "24")
hl.env("QT_QPA_PLATFORM", "wayland;xcb")
hl.env("QT_QPA_PLATFORMTHEME", "qt6ct")
hl.env("GDK_BACKEND", "wayland,x11,*")
hl.env("MOZ_ENABLE_WAYLAND", "1")
hl.env("ELECTRON_OZONE_PLATFORM_HINT", "wayland")
hl.env("OZONE_PLATFORM", "wayland")
hl.env("XDG_SESSION_TYPE", "wayland")
hl.env("XDG_CURRENT_DESKTOP", "Hyprland")
hl.env("XDG_SESSION_DESKTOP", "Hyprland")

-- ~/.config/hypr/bin first on PATH, once (the config reloads in the same process).
local bin = o.cfg .. "/bin"
local kept = { bin }
for entry in (os.getenv("PATH") or "/usr/local/bin:/usr/bin"):gmatch("[^:]+") do
  if entry ~= bin then
    table.insert(kept, entry)
  end
end
hl.env("PATH", table.concat(kept, ":"))

hl.config({
  misc = {
    force_default_wallpaper = 0,
    disable_hyprland_logo = true,
  },
})

hl.gesture({ fingers = 3, direction = "horizontal", action = "workspace" })

-- Window rules (patterns are regular expressions, so dots are escaped as \\.).
o.window(".*", { suppress_event = "maximize" })
o.window("^(com\\.mitchellh\\.ghostty|herdr-app)$", { tag = "+terminal" })
o.window("^(org\\.pulseaudio\\.pavucontrol|nm-connection-editor|qt6ct|nwg-look)$", {
  float = true,
  size = { 900, 600 },
  center = true,
})

-- Noctalia is the whole shell: bar, launcher, notifications, lock, idle, polkit, wallpaper.
hl.on("hyprland.start", function()
  hl.exec_cmd("dbus-update-activation-environment --systemd --all")
  hl.exec_cmd("noctalia")
end)
