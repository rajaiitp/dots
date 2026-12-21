-- Hyprland on CachyOS. Start: `hypr-cachyos` (or log in on tty1).
--
-- ~/.config/hypr/hyprland.lua stays Omarchy's (the home folder is shared with it).
-- This file loads the same personal files from ~/.config/hypr on plain Hyprland:
-- shim.lua stands in for Omarchy's `o` helper, keys.lua keeps Omarchy's key layout
-- on standard tools, base.lua holds what Omarchy's defaults used to provide.

local home = os.getenv("HOME")

-- Hyprland keeps the Lua state across reloads; drop cached modules so edits apply.
for module in pairs(package.loaded) do
  if module:match("^hypr%.") or module:match("^hypr%-cachyos%.") then
    package.loaded[module] = nil
  end
end
package.path = home .. "/.config/?.lua;" .. package.path

o = require("hypr-cachyos.shim")
require("hypr-cachyos.base")
require("hypr-cachyos.keys")

-- Personal files, in the order Omarchy's ~/.config/hypr/hyprland.lua loads them.
require("hypr.monitors")
require("hypr.input")
require("hypr.bindings")
require("hypr.looknfeel")
require("hypr.autostart")
require("hypr.workspaces")
require("hypr.herdr-browser")
require("hypr.qbctl")
