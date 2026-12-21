-- Hyprland on CachyOS: CachyOS's official setup (cachyos-hypr-noctalia 1.2.6-2, with the
-- Noctalia shell) combined with Raja's own files. Omarchy's version of this file is in
-- git history (before 21 Dec 2026).
--
-- Load order, later files win where they overlap:
--   cachyos/*        CachyOS's colours, borders, general settings, window rules (unchanged)
--   omarchy-compat   stand-in for Omarchy's `o` helper, used by the personal files
--   base, keys       environment, autostart, Omarchy's key layout on Noctalia
--   the rest         Raja's own: monitors, input, bindings, look, workspaces, browsers

local home = os.getenv("HOME")

-- Hyprland keeps the Lua state across reloads; drop cached modules so edits apply.
for module in pairs(package.loaded) do
  if module:match("^hypr%.") then
    package.loaded[module] = nil
  end
end
package.path = home .. "/.config/?.lua;" .. package.path

require("hypr.cachyos.colors")
require("hypr.cachyos.decorations")
require("hypr.cachyos.misc")
require("hypr.cachyos.windowrules")

o = require("hypr.omarchy-compat")
require("hypr.base")
require("hypr.keys")

require("hypr.monitors")
require("hypr.input")
require("hypr.bindings")
require("hypr.looknfeel")
require("hypr.autostart")
require("hypr.workspaces")
require("hypr.herdr-browser")
require("hypr.qbctl")
