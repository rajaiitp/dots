# What Claude Code, Codex and Gemini CLI have that our pi lacks

Researched 17 Dec 2026 against pi 1.10.0 with Raja's installed packages. Value and effort ratings
are my judgement, not measurements. Monthly downloads are npm's figures for the community package.

## Verdict

Pi already matches the other three on the basics: skills, MCP, subagents, headless runs, resume,
`@file`, to-dos, web search and a status line. These come from the core or from the packages we
installed. The features people discuss most that pi still lacks are permission rules with a
sandbox, plan mode, rewind that restores files, `/btw` side questions, a second-agent `/review`,
and a `/goal` loop. All three harnesses ship the first three. Every gap already has a community
pi package, so "integrate" mostly means choosing and vetting a package, not writing one.

## Gaps, most discussed first

| # | Feature | Claude Code | Codex | Gemini | Our pi today | Ready package (monthly downloads) | Value | Effort |
|---|---|---|---|---|---|---|---|---|
| 1 | Permission rules: allow, ask and deny per tool, plus an auto-reviewer that answers prompts | 6 modes, auto classifier | approval policy, auto-review | approval modes, policies | none; only the sudo guard | `@gotgenes/pi-permission-system` (93k), `@zhushanwen/pi-permission` (2.5k) | high | med |
| 2 | OS sandbox for shell commands: writes stay in the project, network off | bubblewrap, opt-in | bubblewrap, on by default | Docker or Seatbelt | none (`bwrap` 0.13 is installed) | `@erichll/pi-sandbox` (2k, Anthropic's sandbox runtime), `pi-better-sandbox` (4.6k) | high | med |
| 3 | Plan mode: read-only research, then an approved plan, then edits | Shift+Tab | `/permissions` read-only | `/plan` (Mar 2026) | example extension only | `@plannotator/pi-extension` (106k, plan review with annotations), `@zhushanwen/pi-plan` (2.4k) | high | low |
| 4 | Rewind that restores files as well as the conversation | `/rewind`, Esc Esc | none | `/restore`, shadow git | `/tree` restores the conversation only | `pi-rewind` (24k) | high | low |
| 5 | `/btw`: a side question while the agent works, without interrupting it | built in | none | none | none | `pi-btw` (54k), `@juicesharp/rpiv-btw` (12k, same author as our todo) | med | low |
| 6 | `/review`: a separate agent reviews the diff before commit | `/simplify`, review agents | `/review`, `codex review` | none | `open-code-review-delegate` skill | `pi-review-panel` (0.6k), `@ssh352/pi-review` (1.7k) | med | low |
| 7 | `/goal`: keep working until a check passes | `/goal` | `/goal`, persistent mode | none | Chief does this for fleets only | `pi-goal-loop` (2.4k) | med | low |
| 8 | Background shells and monitors the agent can poll | background bash, Monitor | yes | yes | `hc run --bg` through bash | `@hitori-chan/pi-tasks` (1.3k) | med | med |
| 9 | Context files from subfolders, loaded when the agent first touches them | nested `CLAUDE.md` | nested `AGENTS.md` | JIT `GEMINI.md` | working folder and its parents only | none found | med | low (own extension) |
| 10 | `/context`: what fills the context window, by source | built in | `/status` | footer count | footer shows the percentage only | none found | low | low (own extension) |
| 11 | Hooks declared in settings (format on save, checks on stop) | `settings.json` hooks | hooks | hooks | TypeScript extensions do the same | `pi-code` (18k, reads `.claude` config) | low | low |
| 12 | Worktree per session or subagent | `--worktree` | yes | experimental | fleet scripts (`new-worktree`) | `@narumitw/pi-worktree` (4.6k) | low | low |

Already covered and left out of the table: notifications (Herdr shows each agent's state),
scheduled agents (systemd timers and the Chief), phone control (out of scope), the status line and
usage display (`pi-powerline-footer`, `pi-claude-usage`).

## Swarm features against our Chief fleets

The Chief already has what agent swarms are known for: a lead, persistent workers in their own
worktrees, idle and stuck detection, a backlog, and the option to talk to any worker directly.
Claude Code's agent teams (experimental since Feb 2026) add three things the Chief lacks: a task
list with dependencies that workers claim from themselves, direct messages between workers, and
hooks that can reject a "done" until checks pass. Our own logs show where that would help. Counts
are from `state/decisions.jsonl` and `state/messages.jsonl` in iex_price, hazard_pred and re_dsm.

| # | Improvement | Inspired by | Evidence in our logs | Effort |
|---|---|---|---|---|
| 1 | Stop the Chief extension loading into workers | (our bug) | workers get the Chief's policy, missions and tools: about 2,900 to 3,500 tokens per prompt; iex_price had to tell 2 workers to ignore them | low |
| 2 | Tell every worker automatically when `main` moves | mailbox broadcast (Claude) | 58 of 128 Chief "info" and "direction" messages relay merges, "merge main" or "X exists now" | low |
| 3 | Run checks before a "DONE" reaches the Chief: tests, lint, a reviewer subagent | TaskCompleted hooks (Claude), `/review` (Codex) | the Chief reviews and merges every branch itself; "merge" is in 119 of 435 messages | med |
| 4 | Backlog items with dependencies, claimed by idle workers | shared task list (Claude) | backlog has no dependencies; workers wait "behind" other runs, and every assignment costs a Chief turn | med |
| 5 | A fair queue for heavy jobs instead of a race for the lock | (our need) | hazard_pred: one worker "lost the flock race" repeatedly and warned it "may wait hours" | low |
| 6 | Best-of-N attempts | `--attempts` (Codex cloud) | none; pays only when tests can tell attempts apart | skip |

One caution from published work: extra agents and peer chatter rarely raise quality on their own.
Items 2 to 5 cut the Chief's relay and merge work; they don't add agents.

## Caveats

- **Fleets run unattended.** A permission system that asks would stall every worker. For them,
  use deny rules plus the sandbox and an auto-reviewer, and keep prompts for sessions Raja watches.
- **Packages run with full rights.** Pi extensions run inside the pi process with Raja's
  permissions. Read each package's source before installing, and pin its version, as we already
  do for `pi-subagents`.
- **Downloads measure reach, not quality.** A high count can come from one tool that installs it
  automatically.

## What would change this list

A pi release that builds any of these into the core would drop that row. Pi's README calls the
omissions deliberate, so this is unlikely soon.

## Sources

- Claude Code power-user tips and cheatsheet, Claude Help Center (Dec 2026).
- Pavel Guzenfeld, "Claude Code features I had not tried" (Oct 2026): 18,312 prompts counted by feature.
- Codex CLI 0.178.0 release notes (15 Dec 2026); Codex sandbox and approvals guides (Dec 2026).
- Gemini CLI docs: checkpointing, GEMINI.md, sandbox; "Plan mode is now available" (Mar 2026).
- Pi comparisons: Kunavo, HarnessRouter, particula.tech, getacc.dev (Sep–Dec 2026).
- npm registry search, keyword `pi-package`, 17 Dec 2026.
- Claude Code agent teams: Addy Osmani (Feb 2026), elvex.ai and patrykgolabek.dev guides (2026).
- "Subagents and agent teams for coding", theintelligentcommit.com (Dec 2026): summary of four studies.

## Installed from this list

- `/btw`: `npm:@juicesharp/rpiv-btw@2.16.0`, 17 Dec 2026. Source read before install: no
  dependencies, no install scripts, one command, calls the session's model with no tools.
