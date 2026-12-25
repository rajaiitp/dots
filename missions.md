# Missions: dots

status: active

What this fleet works on, in priority order. The Chief re-reads this before every turn.

## 1. Commits and cleanup (`dots` + project worker templates)

- Repo / folder: `/home/raja/dots` plus template files in `~/Projects/{energy_flows,hazard_pred,iex_price,qsp,re_dsm,rera_risk}` (note: `psast` is not a git repo).
- Goal: Commit this session's Pi/Chief/`pi-usage`/`antigravity` changes cleanly (excluding unrelated dirty files), remove stale leftovers (`pi-claude-usage` patch note, unused `plan-reviewer.md` only if safe or report it), and clean up `~/.config/herdr-core/templates/psast-worker-sonnet.md` duplicate copy + stale Sonnet description.
- Avoid: Pushing to remotes, committing unrelated files (`.zshrc`, `.pi/agent/mcp.json`, `portfolio.*`, `sudo-mcp`, `.pi/agent/antigravity.json`), touching live workers (`t35`, `t36`, `t38`, `t39`).

## 2. Fix `pi-bolted` workspace packaging

- Repo / folder: `/home/raja/Proj/pi-bolted`.
- Goal: Fix `scripts/build-patched-pi.sh` and `scripts/install.sh` so all sibling `@earendil-works/*` workspace packages match the patched build (zero missing files vs `work/pi-src/packages/*/dist`), verify by staging/smoke-testing and atomic install with rollback preserved, and commit locally.
- Avoid: Pushing to remotes, deleting the existing `/home/raja/.local/opt/pi-patched-1.7.1` install, restarting `herdr-core`/`herdr-app`, or touching live workers.

## Standing preferences

- Workers run on `google/antigravity-gemini-4-neon` (via `dots-worker`) to preserve `google-ai-ultra` quota.
- Keep reports short: numbers first, caveats second.
