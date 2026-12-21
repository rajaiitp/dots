-- What Omarchy's defaults provided: environment, look, window rules, autostart.

local cfg = o.cfg

-- Environment (from Omarchy's envs.lua, minus its theme and paths).
hl.env("XCURSOR_SIZE", "24")
hl.env("HYPRCURSOR_SIZE", "24")
hl.env("GDK_BACKEND", "wayland,x11,*")
hl.env("QT_QPA_PLATFORM", "wayland;xcb")
hl.env("MOZ_ENABLE_WAYLAND", "1")
hl.env("ELECTRON_OZONE_PLATFORM_HINT", "wayland")
hl.env("OZONE_PLATFORM", "wayland")
hl.env("XDG_SESSION_TYPE", "wayland")
hl.env("XDG_CURRENT_DESKTOP", "Hyprland")
hl.env("XDG_SESSION_DESKTOP", "Hyprland")

-- Our bin first on PATH, once (the config reloads in the same process).
local bin = cfg .. "/bin"
local kept = { bin }
for entry in (os.getenv("PATH") or "/usr/local/bin:/usr/bin"):gmatch("[^:]+") do
  if entry ~= bin then
    table.insert(kept, entry)
  end
end
hl.env("PATH", table.concat(kept, ":"))

hl.config({
  general = {
    col = {
      active_border = "rgba(d79921ff)",
      inactive_border = "rgba(504945ff)",
    },
  },
  misc = {
    force_default_wallpaper = 0,
    disable_hyprland_logo = true,
  },
  xwayland = {
    force_zero_scaling = true,
  },
  ecosystem = {
    no_update_news = true,
    no_donation_nag = true,
  },
})

hl.gesture({ fingers = 3, direction = "horizontal", action = "workspace" })

-- Window rules.
o.window(".*", { suppress_event = "maximize" })
-- Window-rule patterns are regular expressions (escape dots as \\.), not Lua patterns.
o.window("^(com\\.mitchellh\\.ghostty|herdr-app)$", { tag = "+terminal" })
o.window("^(org\\.pulseaudio\\.pavucontrol|blueman-manager|nm-connection-editor)$", {
  float = true,
  size = { 900, 600 },
  center = true,
})

-- Autostart: bar, notifications, background, idle lock, password prompts, tray applets.
hl.on("hyprland.start", function()
  hl.exec_cmd("dbus-update-activation-environment --systemd --all")
  hl.exec_cmd(o.launch("waybar -c " .. cfg .. "/waybar/config.jsonc -s " .. cfg .. "/waybar/style.css"))
  hl.exec_cmd(o.launch("mako -c " .. cfg .. "/mako.conf"))
  hl.exec_cmd(o.launch("swaybg -c '#282828'"))
  hl.exec_cmd(o.launch("hypridle -c " .. cfg .. "/hypridle.conf"))
  hl.exec_cmd(o.launch("/usr/lib/polkit-gnome/polkit-gnome-authentication-agent-1"))
  hl.exec_cmd(o.launch("nm-applet --indicator"))
  hl.exec_cmd(o.launch("blueman-applet"))
end)
