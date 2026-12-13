-- qbctl's agent browsers: `qbctl --profile NAME` runs a qutebrowser of its own
-- (app id qbctl-NAME, data in ~/.local/share/qbctl/NAME) so agents never touch
-- Raja's browser. Its window waits on the hidden special workspace "qbctl",
-- sized like a desktop browser so pages lay out normally.
-- `qbctl --profile NAME show` toggles that workspace (to watch, or to log in).

o.window("^qbctl-.+$", {
  float = true,
  size = { 1440, 900 },
  center = true,
  workspace = "special:qbctl silent",
})
