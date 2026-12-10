-- qutebrowser lives inside the Herdr desktop app's "Browser" tab:
-- ~/.local/bin/herdr-browser (user service herdr-browser) keeps its window
-- exactly over that tab while the tab is shown, and parks it on a hidden
-- special workspace otherwise. Here it only gets the look of something
-- embedded: floating, no border, rounding, shadow or animation, and it starts
-- hidden until the helper places it.

o.window("^(org\\.qutebrowser\\.qutebrowser|qutebrowser)$", {
  float = true,
  border_size = 0,
  rounding = 0,
  no_anim = true,
  no_shadow = true,
  workspace = "special:herdrweb silent",
})
