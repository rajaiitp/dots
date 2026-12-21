-- Stand-in for Omarchy's `o` helper, so the personal files here that use o.bind,
-- o.window and friends (bindings, workspaces, autostart, herdr-browser, qbctl) work on
-- CachyOS. Cut down from Omarchy's default/hypr/helpers.lua (MIT licence). Omarchy's
-- launchers, menus and panels map to Noctalia or plain apps; unmapped ones notify.

local o = {
  bind_commands = {},
  bind_expressions = {},
  workspaces = {},
}

local home = os.getenv("HOME") or ""
o.cfg = home .. "/.config/hypr"
local noctalia = "noctalia msg "
o.noctalia = noctalia

local function q(value)
  return "'" .. tostring(value):gsub("'", "'\\''") .. "'"
end
o.shell_quote = q

-- `{ omarchy = NAME }` launchers.
local apps = {
  browser = "google-chrome-stable",
  ["browser --private"] = "google-chrome-stable --incognito",
  files = "nautilus --new-window",
  ["files-cwd"] = "nautilus --new-window",
  nautilus = "nautilus --new-window",
  editor = "ghostty -e nvim",
  ["terminal-herdr"] = "herdr-app",
  ["terminal-tmux"] = "ghostty -e tmux",
}

-- Whole Omarchy command lines used by the personal files.
local commands = {
  ["omarchy-menu toggle apps"] = noctalia .. "panel-toggle launcher",
  ["omarchy-menu toggle theme"] = noctalia .. "settings-toggle",
  ["omarchy system lock"] = noctalia .. "session lock",
  ["omarchy-system-lock"] = noctalia .. "session lock",
  ["omarchy-shell shell toggle omarchy.audio"] = noctalia .. "panel-toggle control-center audio",
}

-- `{ menu = NAME }` and `{ panel = NAME }`.
local menus = {
  root = "panel-toggle launcher",
  system = "panel-toggle session",
  theme = "settings-toggle",
  background = "panel-toggle wallpaper",
}
local panels = {
  ["omarchy.audio"] = "panel-toggle control-center audio",
  ["omarchy.bluetooth"] = "panel-toggle control-center bluetooth",
  ["omarchy.network"] = "panel-toggle control-center network",
  ["omarchy.clipboard"] = "panel-toggle clipboard",
  ["omarchy.emojis"] = "panel-toggle launcher /emo",
}

local function missing(what)
  return "notify-send -u low 'Not set up on CachyOS' " .. q(what)
end

function o.launch(command)
  return "uwsm-app -- " .. command
end

local function command_from(value)
  if type(value) == "string" then
    if commands[value] then
      return commands[value]
    elseif value:match("^omarchy") then
      return missing(value)
    end
    return value
  end
  if type(value) ~= "table" then
    return value
  end
  if value.launch then
    return o.launch(value.launch)
  elseif value.omarchy then
    local app = apps[value.omarchy]
    return app and o.launch(app) or missing("omarchy-launch-" .. value.omarchy)
  elseif value.tui then
    return o.launch("ghostty -e " .. value.tui)
  elseif value.menu then
    return menus[value.menu] and noctalia .. menus[value.menu] or missing("menu " .. value.menu)
  elseif value.panel then
    return panels[value.panel] and noctalia .. panels[value.panel] or missing("panel " .. value.panel)
  elseif value.ipc or value.audio or value.brightness or value.webapp or value.panel_at then
    return missing(value.ipc or value.audio or value.brightness or value.webapp or value.panel_at)
  end
  return value -- an hl.dsp dispatcher
end

function o.bind(keys, description, dispatcher, options)
  local opts = options or {}
  if description then
    opts.description = description
  end
  dispatcher = command_from(dispatcher)
  if type(dispatcher) == "string" then
    dispatcher = hl.dsp.exec_cmd(dispatcher)
  end
  return hl.bind(keys, dispatcher, opts)
end

function o.rebind(keys, description, dispatcher, options)
  hl.unbind(keys)
  return o.bind(keys, description, dispatcher, options)
end

function o.bind_toggle(keys, description, toggle, options)
  return o.bind(keys, description, missing("toggle " .. toggle), options)
end

-- Press runs one action, release another (push-to-talk). Simplified from Omarchy's.
function o.bind_hold(keys, press_description, press, release_description, release, options)
  local held = false
  press, release = command_from(press), command_from(release)
  local function run(dispatcher)
    if type(dispatcher) == "string" then
      hl.exec_cmd(dispatcher)
    elseif type(dispatcher) == "function" then
      dispatcher()
    else
      hl.dispatch(dispatcher)
    end
  end
  local press_options, release_options = {}, {}
  for key, value in pairs(options or {}) do
    press_options[key], release_options[key] = value, value
  end
  for _, key in ipairs({ "repeating", "long_press", "click", "drag" }) do
    release_options[key] = nil
  end
  release_options.release, release_options.transparent = true, true
  release_options.ignore_mods, release_options.non_consuming = true, true
  o.bind(keys, press_description, function()
    held = true
    run(press)
  end, press_options)
  o.bind(keys, release_description, function()
    if held then
      held = false
      run(release)
    end
  end, release_options)
end

function o.exec_on_start(command)
  hl.on("hyprland.start", function()
    hl.exec_cmd(command)
  end)
end

function o.launch_on_start(command)
  o.exec_on_start(o.launch(command))
end

function o.notify(message)
  return "notify-send -u low " .. q(message)
end

function o.window(match, rules)
  rules.match = rules.match or {}
  if type(match) == "string" then
    rules.match.class = match
  else
    for key, value in pairs(match) do
      rules.match[key] = value
    end
  end
  hl.window_rule(rules)
end

function o.transparent_window(match, opacity)
  o.window(match, { opacity = opacity or "0.985 0.96" })
end

-- workspaces.lua sets o.workspaces.reconcile; Omarchy called it when monitors come and go.
-- Same hooks as Omarchy's monitor-workspaces.lua.
local function reconcile(added, gone)
  if o.workspaces.reconcile then
    o.workspaces.reconcile(added, gone)
  end
end
hl.on("hyprland.start", function()
  reconcile()
end)
hl.on("config.reloaded", function()
  reconcile()
end)
hl.on("monitor.added", function(monitor)
  reconcile(monitor and monitor.name)
end)
hl.on("monitor.removed", function(monitor)
  local name = monitor and monitor.name
  hl.timer(function()
    reconcile(nil, name)
  end, { type = "oneshot", timeout = 1 })
end)

return o
