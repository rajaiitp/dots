-- Learn how to configure Hyprland: https://wiki.hypr.land/Configuring/Start/

-- Omarchy's bootstrap keeps path setup out of this user config.
dofile((os.getenv("OMARCHY_PATH") or "/usr/share/omarchy") .. "/default/hypr/bootstrap.lua")

-- Disable all Omarchy default bindings. Add your own in hypr/bindings.lua.
-- omarchy_default_bindings = false
--
-- Or disable only bindings for Omarchy's preinstalled apps/web apps while
-- keeping core window-manager bindings:
-- omarchy_preinstalled_bindings = false

-- Load Omarchy defaults.
require("default.hypr.omarchy")

-- Put your personal overrides in these files. They're loaded after Omarchy's
-- defaults so package updates can improve the defaults without rewriting your
-- ~/.config/hypr files.
require("hypr.monitors")
require("hypr.input")
require("hypr.bindings")
require("hypr.looknfeel")
require("hypr.autostart")

-- Toggle config flags dynamically.
require("default.hypr.toggles")

-- Add any other personal Hyprland configuration below.
-- Disable every remaining per-window opacity rule from the defaults/apps.
o.window(".*", { opacity = "1 override 1 override 1 override" })

-- Popcorn Time's NW.js/XWayland window requests floating; keep it tiled.
o.window("^Popcorn-Time$", { float = false })

-- Picture-in-picture video: smaller, in the bottom-right corner 8px from the edges
-- (overrides Omarchy's 600x338 top-right default; the last matching rule wins).
-- Must match the "pip" tag: Hyprland re-applies tag-matched rules after all the
-- others, so a title-only rule loses to Omarchy's tag rule on every new window.
-- move uses the size numbers, not window_w/window_h: those are read before size applies.
o.window({ tag = "pip" }, {
  size = { 376, 211 },
  move = { "(monitor_w-384)", "(monitor_h-219)" },
})
-- o.window("qemu", { workspace = "5" })
