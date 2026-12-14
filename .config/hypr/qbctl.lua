-- qbctl's agent browsers: `qbctl --profile NAME` runs a qutebrowser of its own
-- (app id qbctl-NAME, data in ~/.local/share/qbctl/NAME) so agents never touch
-- Raja's browser. Its window waits on the hidden special workspace "qbctl",
-- sized like a desktop browser so pages lay out normally.
-- The "agent" one is shown inside Herdr's "Agent browser" tab by
-- ~/.local/bin/herdr-browser (like hypr/herdr-browser.lua for Raja's), so it gets
-- the same embedded look: no border, rounding, shadow or animation.
-- `qbctl --profile NAME show` brings that tab forward (--overlay: this workspace).

o.window("^qbctl-.+$", {
  float = true,
  size = { 1440, 900 },
  center = true,
  border_size = 0,
  rounding = 0,
  no_anim = true,
  no_shadow = true,
  workspace = "special:qbctl silent",
})
