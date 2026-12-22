# Dots

Configuration for Raja's ThinkPad running CachyOS with Hyprland and the Noctalia
shell. `./install.sh` links everything into `$HOME`; `system/` sets up the
machine itself.

## Layout

- **Dotfiles**, linked into `$HOME` by `install.sh`:
  - `.config/`: Hyprland (`hypr`, CachyOS's setup combined with personal files),
    Noctalia, Ghostty, Herdr (`herdr`, `herdr-app`, `herdr-core`, `herdr-resume`),
    Neovim, qutebrowser, mddog, tuios, tuicr, tmux, mise, PipeWire and
    WirePlumber fixes, git, zsh, starship, and user services (`systemd/user`).
  - `.zshrc`, `.zimrc`, `.gitconfig`, `mimeapps.list` (default apps).
  - `.local/bin/`: personal scripts.
  - `.pi/`: the pi agent's settings, extensions, skills and themes.
- **`system/`**: run with sudo on CachyOS, each re-runnable.
  - `install-cachyos-subvol.sh`: how CachyOS was installed into the `@cachyos`
    subvolume, and the `rebuild-uki` boot-image hook.
  - `setup-cachyos-desktop.sh`: Hyprland, Noctalia, the SDDM login screen,
    Herdr and Chrome.
  - `cachyos-apps.sh`: CLI tools, services, firewall, and the units in
    `system/units/` (battery thresholds 45-50 %, Wi-Fi driver unload before sleep).
  - `install-internal-rescue.sh`: the encrypted rescue system on its own partition.
  - `add-disk-swap.sh`: 8 GB swapfile in its own `@swap` subvolume, used after
    zram fills, so systemd-oomd doesn't kill apps when the fleets' jobs take RAM.

## Use

```sh
./install.sh             # links, pi packages, herdr-resume, zsh with Zimfw, patched tuios
./install.sh links       # links only
./install.sh --dry-run   # show what would happen
```

Anything in a link's way is moved aside to `NAME.bak.TIMESTAMP`. The repository
uses a sparse checkout: add a new top-level config folder with
`git sparse-checkout add .config/NAME`.
