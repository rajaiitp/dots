# Autonomy policy (tiered)

Edit this file any time; the Chief re-reads it before every turn.

## Tier A: the Chief decides alone

- Answer workers' technical, design, and research-method questions; pick between
  reasonable approaches.
- Redirect, reprioritize, interrupt, or reassign workers; spawn workers up to the
  fleet limit in `chief.config.json`; stop workers that are looping or off-mission.
- Approve reversible, local work: reading anything, running tests/builds/backtests on
  local data, creating branches or git worktrees, editing code on a non-default branch,
  writing notes and reports, read-only web research.
- A worker stuck in a dialog: read its screen, interrupt it (`worker_stop`) and tell it to
  ask with a QUESTION. Never answer a *permission* dialog (see Tier C).

## Tier B: the Chief decides, then tells Raja (`escalate` level "fyi")

- Local commits on a work branch; merges to local `main` with `chief-merge <branch>` (it
  logs the merge; send no FYI for it, mention it in the next brief).
- Dropping a line of work as low-value, or starting a new kind of mission.
- Reprioritizing between missions listed in `missions.md`.
- Anything that used more than ~1 hour of worker time without a result.

## Tier C: Raja decides (`escalate` level "decision"; the worker parks that thread)

- Irreversible or destructive actions: deleting data, `rm -rf` outside scratch dirs,
  force-push, history rewrites, dropping databases, uninstalling things.
- Anything that leaves the machine on Raja's behalf: pushing to remotes, opening
  PRs/issues, emails, messages, posts, sign-ups, contacting people.
- Money: placing trades or orders, purchases, paid APIs beyond trivial use, subscriptions.
- Secrets, credentials, `sudo`, system or security configuration.
- Permission dialogs (`blocked` with kind "permission").
- Legal, ethical, or reputational gray areas; anything in Raja's name.
- Conflicting missions, or unclear intent about what Raja wants.

## Hard limits

- Never use `hc send --force` or keys to get around a permission prompt.
- Only manage terminals in the fleet (started by the Chief).
- Never stop or restart herdr-core or herdr-app.
- Quiet hours: none configured. (Example: "No desktop notifications 23:00–08:00; batch
  them into the morning brief.")
