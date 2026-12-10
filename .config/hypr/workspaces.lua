-- A fixed workspace split, in place of Omarchy's per-monitor workspaces:
-- workspaces 1-4 live on the external monitor while one is connected, and every
-- other workspace on the laptop panel. With no external monitor, all of them are
-- on the laptop (and with the laptop panel off, all on the external).
-- Super + N always means workspace N, wherever it lives.
--
-- Omarchy's monitor-workspaces module still loads; this replaces its reconcile
-- (which every monitor/config event calls through o.workspaces) and rebinds the
-- workspace keys it set. The bar uses raja.workspaces, which shows real numbers.

local EXTERNAL_COUNT = 4

local function internal(monitor)
  return monitor.name:match("^eDP") or monitor.name:match("^LVDS") or monitor.name:match("^DSI")
end

local function regular(workspace)
  return workspace and not workspace.special and workspace.id > 0
end

-- The laptop panel and the external monitor, either of which may be missing.
-- `gone` names a monitor Hyprland still lists while reporting its removal.
local function displays(gone)
  local laptop, external
  for _, monitor in ipairs(hl.get_monitors() or {}) do
    if monitor.name ~= gone and not monitor.is_mirror and not monitor.name:match("^HEADLESS") then
      if internal(monitor) then
        laptop = laptop or monitor
      else
        external = external or monitor
      end
    end
  end
  return laptop, external
end

-- The monitor a workspace belongs on.
local function home(id, laptop, external)
  if external and (id <= EXTERNAL_COUNT or not laptop) then
    return external
  end
  return laptop or external
end

-- What a monitor falls back to showing: the lowest of its own workspaces that
-- exists anywhere, else its first.
local function fallback(monitor, laptop, external)
  local best
  for _, workspace in ipairs(hl.get_workspaces() or {}) do
    if regular(workspace) and home(workspace.id, laptop, external).name == monitor.name
      and (not best or workspace.id < best) then
      best = workspace.id
    end
  end
  if best then
    return best
  end
  return (external and monitor.name == external.name or not external) and 1 or EXTERNAL_COUNT + 1
end

-- Show a workspace on a monitor, bringing it over or creating it there.
local function show(monitor, id)
  local workspace = hl.get_workspace(id)
  if workspace and workspace.monitor and workspace.monitor.name ~= monitor.name then
    hl.dispatch(hl.dsp.workspace.move({ workspace = tostring(id), monitor = monitor.name }))
    workspace = hl.get_workspace(id)
  end

  if workspace then
    monitor:set_workspace({ workspace = workspace.name })
  else
    hl.dispatch(hl.dsp.focus({ monitor = monitor.name }))
    hl.dispatch(hl.dsp.focus({ workspace = tostring(id) }))
  end
end

local arranging = false

local function arrange_now(laptop, external, gone)
  local focused_window = hl.get_active_window()
  local focused_monitor = hl.get_active_monitor()
  local changed = false

  -- Put a monitor on one of its own workspaces; returns the one it shows.
  local function own_view(monitor)
    local active = monitor.active_workspace
    if regular(active) and home(active.id, laptop, external).name == monitor.name then
      return active.id
    end
    local id = fallback(monitor, laptop, external)
    show(monitor, id)
    changed = true
    return id
  end

  -- 1. Views first, so no workspace is moved away while a monitor shows it.
  --    (Bringing one over can still leave the other monitor on a fresh empty
  --    workspace Hyprland picks; that monitor's own turn below replaces it.)
  local views = {}
  for _, display in ipairs({ external, laptop }) do
    local monitor = display and hl.get_monitor(display.name)
    if monitor then
      views[monitor.name] = own_view(monitor)
    end
  end

  -- 2. Move the rest. Empty ones are left alone: Hyprland drops them once unseen.
  for _, workspace in ipairs(hl.get_workspaces() or {}) do
    if regular(workspace) and workspace.monitor and (workspace.windows or 0) > 0 then
      local target = home(workspace.id, laptop, external)
      if target and workspace.monitor.name ~= target.name then
        hl.dispatch(hl.dsp.workspace.move({ workspace = tostring(workspace.id), monitor = target.name }))
        changed = true
      end
    end
  end

  -- 3. A workspace moved onto a monitor is shown there; go back to the view chosen above.
  for name, id in pairs(views) do
    local monitor = hl.get_monitor(name)
    local active = monitor and monitor.active_workspace
    if monitor and not (active and active.id == id) then
      local workspace = hl.get_workspace(id)
      if workspace and workspace.monitor and workspace.monitor.name == name then
        monitor:set_workspace({ workspace = workspace.name })
        changed = true
      else
        own_view(monitor)
      end
    end
  end

  if changed then
    if focused_window and hl.get_window("address:" .. focused_window.address) then
      hl.dispatch(hl.dsp.focus({ window = "address:" .. focused_window.address }))
    elseif focused_monitor and focused_monitor.name ~= gone and hl.get_monitor(focused_monitor.name) then
      hl.dispatch(hl.dsp.focus({ monitor = focused_monitor.name }))
    end
  end
end

-- Put every workspace on its monitor, and every monitor on one of its own.
local function arrange(_added, gone)
  if arranging then
    return
  end
  local laptop, external = displays(gone)
  if not laptop and not external then
    return
  end
  arranging = true
  local ok, err = pcall(arrange_now, laptop, external, gone)
  arranging = false
  if not ok then
    print("hypr.workspaces: " .. tostring(err))
  end
end

-- Omarchy's hyprland.start, config.reloaded and monitor added/removed hooks all
-- call o.workspaces.reconcile, so they run this instead.
o.workspaces.reconcile = arrange

-- A workspace made some other way (a window rule, a relative switch) goes to
-- its monitor too, once Hyprland has finished making it.
hl.on("workspace.created", function(workspace)
  if regular(workspace) and not arranging then
    hl.timer(function()
      arrange()
    end, { type = "oneshot", timeout = 50 })
  end
end)

-- Key actions. Each is a function for hl.dispatch, and `hyprctl dispatch
-- 'o.split.focus(3)'` runs the same thing (the bar and the keybindings menu use that).
local split = {}
o.split = split

local function action(fn, expression)
  o.bind_expressions[fn] = expression
  return fn
end

-- Make a workspace that doesn't exist yet on its own monitor.
local function prepare(id)
  if hl.get_workspace(id) then
    return
  end
  local laptop, external = displays()
  local target = home(id, laptop, external)
  local active = hl.get_active_monitor()
  if target and active and target.name ~= active.name then
    hl.dispatch(hl.dsp.focus({ monitor = target.name }))
  end
end

function split.focus(id)
  return action(function()
    prepare(id)
    hl.dispatch(hl.dsp.focus({ workspace = tostring(id) }))
  end, "o.split.focus(" .. id .. ")")
end

function split.move_window(id, follow)
  return action(function()
    local window = hl.get_active_window()
    if not window then
      return
    end
    hl.dispatch(hl.dsp.window.move({ workspace = tostring(id), follow = follow ~= false, window = "address:" .. window.address }))
    arrange()
  end, "o.split.move_window(" .. id .. (follow == false and ", false" or "") .. ")")
end

-- Moving a workspace to another monitor by hand still works; it stays there
-- until the next monitor change or config reload puts it back.
function split.move_to_monitor(direction)
  return action(function()
    local target = hl.get_monitor(direction)
    if target then
      hl.dispatch(hl.dsp.workspace.move({ monitor = target.name }))
    end
  end, "o.split.move_to_monitor(\"" .. direction .. "\")")
end

for id = 1, 10 do
  local key = "code:" .. tostring(id + 9)
  for _, keys in ipairs({ "SUPER + " .. key, "SUPER + SHIFT + " .. key, "SUPER + SHIFT + ALT + " .. key }) do
    hl.unbind(keys)
  end
  o.bind("SUPER + " .. key, "Switch to workspace " .. id, split.focus(id))
  o.bind("SUPER + SHIFT + " .. key, "Move window to workspace " .. id, split.move_window(id))
  o.bind("SUPER + SHIFT + ALT + " .. key, "Move window silently to workspace " .. id, split.move_window(id, false))
end

for direction, name in pairs({ l = "LEFT", r = "RIGHT", u = "UP", d = "DOWN" }) do
  hl.unbind("SUPER + SHIFT + ALT + " .. name)
  o.bind("SUPER + SHIFT + ALT + " .. name, "Move workspace to " .. name:lower() .. " monitor", split.move_to_monitor(direction))
end
