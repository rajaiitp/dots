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
require("hypr.workspaces") -- 1-4 on the external monitor, the rest on the laptop
require("hypr.herdr-browser") -- qutebrowser shown inside Herdr's Browser tab
require("hypr.qbctl") -- qbctl's agent browsers wait on the hidden workspace special:qbctl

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

-- Unplugging a display can leave a workspace with no monitor: its number
-- can't be switched to and its windows sit off-screen. Seen with a workspace
-- holding only a pinned picture-in-picture video. Omarchy's own cleanup skips
-- such workspaces, so once it has run, move them and any window left without
-- a monitor onto the focused display, and bring floating ones into view.
local function rescue_orphans()
  local target = hl.get_active_monitor() or (hl.get_monitors() or {})[1]
  if not target then
    return
  end

  local moved = false
  for _, workspace in ipairs(hl.get_workspaces() or {}) do
    if workspace.id > 0 and not workspace.monitor then
      hl.dispatch(hl.dsp.workspace.move({ workspace = tostring(workspace.id), monitor = target.name }))
      moved = true
    end
  end

  -- Monitor size is in pixels; windows are placed in scaled, unrotated units.
  local width, height = target.width / target.scale, target.height / target.scale
  if target.transform % 2 == 1 then
    width, height = height, width
  end
  local function clamp(value, low, high)
    return high < low and low or math.max(low, math.min(value, high))
  end

  for _, window in ipairs(hl.get_windows() or {}) do
    if window.mapped and not window.monitor then
      local selector = "address:" .. window.address
      hl.dispatch(hl.dsp.window.move({ monitor = target.name, follow = false, window = selector }))
      local placed = hl.get_window(selector)
      if placed and placed.floating then
        hl.dispatch(hl.dsp.window.move({
          x = clamp(placed.at.x, target.x + 8, target.x + width - placed.size.x - 8),
          y = clamp(placed.at.y, target.y + 8, target.y + height - placed.size.y - 8),
          window = selector,
        }))
      end
      moved = true
    end
  end

  if moved and o.workspaces and o.workspaces.reconcile then
    o.workspaces.reconcile()
  end
end

hl.on("monitor.removed", function()
  -- Omarchy reconciles 1 ms after the removal; run after it.
  hl.timer(rescue_orphans, { type = "oneshot", timeout = 500 })
end)
-- o.window("qemu", { workspace = "5" })
