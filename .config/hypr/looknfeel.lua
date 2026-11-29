-- Migrated from the previous Hyprland layout configuration.
hl.config({
  general = {
    gaps_in = 4,
    gaps_out = 8,
    border_size = 2,
    resize_on_border = true,
    layout = "dwindle",

  },

  decoration = {
    active_opacity = 1,
    inactive_opacity = 1,
    rounding = 0,

    blur = {
      enabled = false,
      size = 0,
    },

    shadow = {
      enabled = false,
    },
  },

  animations = {
    enabled = false,
  },
})

-- Opt another application in to Omarchy's standard transparency.
-- Find its class with: hyprctl clients
-- o.transparent_window("my-app")
-- o.transparent_window("my-app", "0.9 0.85") -- Custom active/inactive opacity.
