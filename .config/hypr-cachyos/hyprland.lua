-- Temporary pointer (21 Dec 2026): the Hyprland session started before the move still reads
-- this path. The config now lives in ~/.config/hypr. Delete this folder after the next login.
dofile(os.getenv("HOME") .. "/.config/hypr/hyprland.lua")
