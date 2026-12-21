## Review: Chief extension change (`/tmp/chief-dev`)

**Verdict: BLOCK on three small fixes (1–3 below); the rest is OK with notes.** The five goals are implemented and mostly correct; what fails is fail-closed behaviour in the leak fix, one unguarded exception in `chief-merge` that defeats its own rollback, and an empty `checks` list in every real project.

### Bugs

1. **P1 — leak fix fails open.** `index.ts:443-448`: if `hc get` throws/times out, `catch {}` falls through and the worker proceeds as a Chief. Workers run in worktrees (`~/Projects/*-wt/<name>`), which carry a tracked `chief.config.json` (`re_dsm-wt/re-data/`), so `findRoot` returns the worktree and `acquireLock` uses the worktree's own `state/chief.lock` — it always succeeds. Result: acting Chief with tools, follower on the fleet label, `setRuntime({chief})`, exactly the leak the review documented. Fix: `catch { return hideTools(); }` and give that call a short timeout (`hc.json(["get", me], { timeout: 10_000 })`), since `session_start` blocks pi startup on it (agent-session.js:2837).

2. **P1 — `chief-merge` leaves main unverified on check timeout.** `bin/chief-merge:48` `subprocess.run(..., timeout=1800)` raises `TimeoutExpired`, which is uncaught; at `:131-134` that happens *after* the merge and *before* `reset --hard`, so main keeps the merged commit, the script dies with a traceback, no workers are told. Fix: in `run_checks` wrap the run in `try/except subprocess.TimeoutExpired: print("FAIL (timeout)"); return False`.

3. **P1 — no project has `checks`.** None of `re_dsm|iex_price|hazard_pred/chief.config.json` has `checks` or `mainBranch`, so `--check` prints "no checks configured" then "checks passed" (`chief-merge:72`) and workers send DONE believing they were gated. Add e.g. `"checks": [".venv/bin/ruff check .", ".venv/bin/pytest -q"]` per project (hazard: `ruff check analysis/` per its template). Also `chief-merge` is on nobody's PATH (`~/.local/bin` has no entry); add the symlink or the spawn text at `index.ts:625` sends workers to a missing command.

4. **P2 — stale check ignores `parked`.** `index.ts:384-391`: a worker parked while `working` (waiting on a job) still raises `stale:` every sweep. Goal 4 says the sweep skips parked workers. Fix: add `|| reg[t.address]?.parked` to the `continue` at `:385`.

5. **P2 — parked is invisible.** `fleetLines` (`:166-174`) and the `fleet` tool (`:573-577`) never show `parked`, so the Chief cannot see which workers it silenced. Fix: append `${rec?.parked ? " parked" : ""}` after the status.

6. **P2 — `--check` misses untracked files.** `chief-merge:36` uses `--untracked-files=no`, so a worker's new, never-`git add`ed module passes `--check`, then the merge lacks it. Keep `-uno` for main (`:117`), drop it in `check()`.

7. **P2 — `hc send` timeout in `tell_overlapping`** (`chief-merge:100`): `TimeoutExpired` is uncaught, aborting the loop so later workers aren't told; sends are sequential, so up to 150 s × N inside the Chief's bash call. Wrap in `try/except`, consider `timeout=30`.

8. **P2 — `.bak` litter in the dots repo.** `index.ts:126-128`: `~/.config/herdr-core/templates/*.md` live in `~/dots/.config/herdr-core/templates/` (tracked). Renaming leaves untracked `*.md.bak` files plus a typechange. Git history already holds the old copy: `fs.rmSync(hcTpl, { force: true })` instead.

9. **P2 — `/tree` can re-activate hidden tools.** pi restores the transcript's tool loadout on tree navigation (agent-session.js:3557, after `session_start`). `act()` makes this harmless for acting tools; only cosmetic. Optional one-liner: `pi.on("session_tree", () => { if (!active) hideTools(store ? READ_TOOLS : []); })`.

Checked and found sound: worktrees share hooks via `--git-path hooks` (common dir) so the spawn-time guard is idempotent (`cur === PUSH_GUARD` at `:102`); `reset --hard` only when `HEAD == after` on a clean main; `announceFrom` is set only when `prev !== me` and cleared before the sends, which are `void` and parallel so they don't block; a report clears `parked` (`:523`); `capacityNoted` resets when no longer short; pi-subagents children are headless (rpc/json) so `ctx.mode !== "tui"` hides tools — its `subagents_enable` loader could not be grepped in the minified bundle, so "no re-activation" is unverified.

### Bloat (cut)

- `roleReady` (`index.ts:67, 434-437, 531`) and the `startRole` split. pi awaits `emit(session_start)` in `bindExtensions` before any run can start (agent-session.js:2837), so `before_agent_start` cannot precede it. Inline `startRole` into the handler and drop the promise/await (4 lines). Side benefit: a thrown `config()` error no longer re-throws on every turn.
- `index.ts:862` `p.action === "list" ? need() : act()` — the `backlog` tool is hidden for observers, so the branch is dead. Use `act()`.
- `index.ts:625` worker instruction about `chief-merge --check` is sent to research/web workers with no checkout. Gate on `p.domain === "code"` or move it to `policy.md`/templates.
- `index.ts:699` writes `fleet.json` a second time on every `tell`; fold `parked` into the single upsert (make it unconditional for all kinds).

### Essential and missing

- `checks` + PATH install (item 3). Without them goals 3 and part of 5 are no-ops.
- Fail-closed worker detection (item 1).
- A note for Raja that `git push` in the three repos now needs `ALLOW_PUSH=1` (hook at `.git/hooks/pre-push`, never removed).

Test to run (supervisor): start pi in `~/Projects/re_dsm-wt/re-data` with `HC_TERMINAL_ID` set to a worker address and `hc` unreachable (`PATH` without hc) and confirm no Chief tools appear.