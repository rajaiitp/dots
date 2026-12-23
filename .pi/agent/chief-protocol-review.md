# The Chief protocol against the swarm modes

A review of how our Chief talks to its workers, scored against Claude Code agent teams,
Codex multi-agent, Gemini CLI subagents, pi-subagents and the A2A wire standard. Written
23 Dec 2026 from the Chief source (`extensions/chief/`), `hc --help`, and the sources listed at
the end. Scores are judgements against the rubric below, with the evidence for each in the
notes; they are not measurements.

## Verdict

Our Chief is the best of the group at running and watching workers, and the weakest at
carrying messages. It scores 19 of 30 on the rubric; Claude Code agent teams and Codex score
22, the A2A standard 26. Every point we lose is in one place: messages travel as keystrokes
typed into a terminal, so they have no envelope, no sender check, no delivery check beyond
"the paste went in", and no rule about who may type into whom. Every point we win is in the
other place: workers are real terminals that survive restarts, that Raja can watch and take
over, that can run any agent (pi, Claude, Codex) and can live on another machine over ssh.

The fix is narrow. Keep `hc` for spawning, reading, interrupting and watching. Replace the
typed message path with a per-agent mailbox file and a small worker-side pi extension, the
design Claude Code and Codex both arrived at. That costs about 400 lines and closes the four
safety holes listed under "Where typing fails".

## The rubric

Ten things an agent-to-agent message protocol needs, each scored 0 to 3: 0 absent, 1 a
convention or a partial feature, 2 present with limits, 3 solid.

| # | Criterion | What a 3 looks like |
|---|---|---|
| 1 | Addressing and discovery | Stable names, a way to list peers, groups, nesting |
| 2 | Message structure | Typed envelope (id, sender, kind, time) set by the system, not by the text |
| 3 | Delivery semantics | Queue versus wake is explicit; busy recipients handled; a send reports success |
| 4 | Isolation from the recipient's stream | A message arrives as a message, never as input to whatever program is in front |
| 5 | Control channel | Idle, blocked, exit, shutdown and approvals are structured events handled by code, not model text |
| 6 | Shared work state | A task list peers can read, claim under a lock, with dependencies |
| 7 | Authority and safety | Messages cannot grant permissions; who may send to whom is enforced; forged senders are impossible |
| 8 | Persistence and recovery | Agents, messages and state survive a restart; a lost agent is recoverable |
| 9 | Observability | A human can watch, read the log and step in |
| 10 | Reach | Across processes, machines and vendors |

## Scores

| Criterion | Chief / hc | Claude Code teams | Codex multi-agent | Gemini CLI | pi-subagents | A2A v1.0 |
|---|---|---|---|---|---|---|
| 1 Addressing | 2 | 2 | 3 | 1 | 2 | 3 |
| 2 Structure | 1 | 2 | 2 | 2 | 2 | 3 |
| 3 Delivery | 2 | 2 | 3 | 1 | 3 | 3 |
| 4 Isolation | 1 | 3 | 3 | 3 | 3 | 3 |
| 5 Control channel | 2 | 3 | 2 | 1 | 2 | 3 |
| 6 Shared work state | 1 | 3 | 2 | 0 | 1 | 2 |
| 7 Authority, safety | 1 | 3 | 2 | 2 | 2 | 3 |
| 8 Persistence | 3 | 1 | 3 | 1 | 2 | 2 |
| 9 Observability | 3 | 2 | 1 | 1 | 1 | 1 |
| 10 Reach | 3 | 1 | 1 | 2 | 2 | 3 |
| **Total** | **19** | **22** | **22** | **14** | **20** | **26** |

A2A is a wire standard, not a fleet runner: it says nothing about spawning or watching agents.
It is in the table as the reference for what a message should look like.

## How each one carries a message

**Chief / hc (ours).** Chief to worker: `worker_tell` runs `hc send <t> "<text>"`, which pastes
the text into the worker's terminal and presses Enter. If the worker's pi is busy, pi treats the
typed text as steering. Worker to Chief: `hc send <chief> "DONE: …"`, the same paste into the
Chief's terminal; herdr-core wraps it in an `<hc from="t5">` tag, and the Chief's extension finds
that tag with a regular expression on its own input. The four message kinds (DONE, QUESTION,
FINDING, and the Chief's assign/answer/direction/info) are conventions in the worker template.
Control signals are separate and structured: an `hc events` JSON stream reports idle, blocked
and exited terminals. Messages are logged to `state/messages.jsonl`; assignments get a report
file.

**Claude Code agent teams.** One JSON mailbox file per agent under
`~/.claude/teams/<team>/inboxes/`, written under a file lock; a send counts as sent only when
the write succeeds. Ordinary messages are surfaced to the recipient as an attachment at its
next turn, never mid-turn. Protocol messages (idle_notification, shutdown_request,
plan_approval_request, permission_request) are JSON validated against schemas and dispatched
to code, never shown to the model. A shared task list (`TaskCreate/List/Update`) has
dependencies and self-claiming under a lock. A message from another agent can never answer a
permission prompt. Weak points: in-process teammates cannot be resumed and the team folder is
deleted at exit; plan approval is granted without review; same machine and Claude only.

**Codex multi-agent (v2).** Child agents are threads in a tree inside one root session, with a
path, nickname, role and depth. The verbs are explicit: `send_message` only queues,
`followup_task` queues and wakes an idle child, `wait_agent` waits for a status change,
`interrupt_agent` cancels the current turn. A message board in SQLite has named channels and
deduplicates by request id. Children inherit the parent's sandbox and approval policy, with
capacity and budget caps. Weak points: everything is inside one process, with no terminal per
agent to watch; Codex only.

**Gemini CLI subagents.** A subagent is a tool: the main agent calls it, the subagent runs in its
own context with an allow-listed tool set, and returns one result. There is no messaging while
it works, no shared state and no nesting. Its strength is reach: a remote subagent is any A2A
agent over the network, with the A2A card, auth and streaming handled for you.

**pi-subagents (what we have in-session).** Children are runs with ids; the parent is woken
natively on completion, can steer or resume a retained child, and a child can raise
`contact_supervisor` with a typed reason (decision, interview, progress). Output is bound to
files. It is in-process and session-bound, so it is the right tool for a review or a parallel
search, not for a fleet that outlives the session.

**A2A v1.0.** Every message has an id, a context id, an optional task id, a role and typed parts
(text, file, data). Tasks have a state machine (submitted, working, input-required,
auth-required, completed, failed, cancelled, rejected), artifacts and history. Sends can block,
return at once, stream, or push to a webhook. Agents publish a signed card with skills and
auth schemes. It carries no notion of a shared board or of watching an agent work.

## Where typing fails

Four holes follow from carrying messages as keystrokes. None has bitten yet; all are open.

1. **The text goes to whatever is in front.** `worker_tell` checks that the terminal is in the
   fleet, alive and not blocked on a dialog. It does not check that pi is the foreground
   program. If a worker's pi has exited to a shell, or a pager or git editor is open, the
   message is typed there; a shell runs it as a command. `hc send --if idle` and the
   foreground field that `hc get` returns are enough to close this.
2. **The sender is text.** The Chief attributes a report by matching `<hc from="…">` in its
   input. Any text containing that tag is attributed to that address, so a worker, or a file a
   worker pastes, can impersonate another worker. The tag should be set by the transport and
   invisible to the content.
3. **Worker text is user-role input to the Chief.** A report lands in the Chief's conversation
   with the same standing as Raja's typing. Anything a worker read on the web or in a repo can
   therefore address the Chief directly. Claude Code's rule, "recipients are told the message
   came from another session", is the right default.
4. **Anyone may type into anyone.** `hc send` has no access control: a worker can type into the
   Chief, into another fleet's Chief, or into one of Raja's shells. Policy forbids it; nothing
   enforces it. A mailbox directory per fleet with file permissions enforces it for free.

Two smaller costs: a send is "delivered" when the paste went in, not when the agent read it,
so a message typed into a pi that then crashes is lost silently; and the queue-versus-wake
distinction that Codex makes explicit is implicit in pi's "typed while busy means steering",
which a Claude or Codex worker does not share.

## What to keep

The terminal model is the reason our fleet works at all on a shared laptop, and no swarm
mode offers it:

- Workers survive a Herdr restart and a reboot (`hc keep`), and the Chief lock and state
  files resume where they were. Claude Code loses in-process teammates at exit.
- Raja can see every worker in a Herdr tab, read its screen, type into it, and the Chief logs
  every decision with a rationale to `decisions.jsonl`. Codex shows none of this.
- A worker can be any program that reads a terminal, including Claude Code and Codex, and
  can run on another machine over ssh. The others are single-vendor and single-machine.

## Recommendation: a mailbox under the terminals

Change the message path only. Spawn, read, events, interrupt and kill stay on `hc`.

- **Mailbox.** One append-only file per agent, `state/mailbox/<addr>.jsonl`, written under
  `flock`. Message: `{id, ts, from, to, kind, text, re?, report?}` with `kind` one of
  assign, answer, direction, info, question, done, finding. The directory is per fleet; a
  worker's process can write only to its own fleet's files.
- **Worker side.** A small pi extension, loaded by the worker template, with one tool
  `chief_send(kind, text)` that appends to the Chief's file and stamps `from` from the
  worker's own address (environment set at spawn), and a watcher that delivers new inbox
  entries as a message at the start of the worker's next turn, or wakes it if idle. No typing
  in either direction for pi workers.
- **Chief side.** `worker_tell` appends to the worker's file; `hc send` becomes the fallback
  for workers that are not pi, guarded by `--if idle` and a foreground check. Reports arrive
  through a watcher on the Chief's own file, injected as a message tagged as coming from a
  worker, not as user input.
- **Kept as is.** `hc events` for idle, blocked and exit; the backlog and report files; the
  escalation tiers in `policy.md`.

Order of work, each step independently useful: the foreground check in `worker_tell` (ten
lines, closes hole 1), the worker extension and mailbox (closes 2 to 4), then the Chief-side
watcher. Review with the Fable 5.1 reviewer before building, as the Chief rules say.

What would change this recommendation: if herdr-core adds a typed message API to `hc` (it
already has `hc put` for files and `hc events --doc` for documents), the mailbox should use
that instead of our own files.

## Built (23 Dec 2026)

All three steps, after a Fable 5.1 review of the design (`/tmp/chief-mailbox-review.md` at the
time; its changes are in). What differs from the recommendation above:

- The Chief's inbox is the fixed `state/mailbox/chief/`, not its address, so a takeover strands
  no mail and no announcement to workers is needed.
- One file per message (`<ms>-<seq>-<from>.json`, written as `.tmp` in the same folder and
  renamed) instead of an append-only log: no locks, and "read" is an explicit move to `read/`.
  Polling every 3 s, no `fs.watch`.
- The worker reads its mailbox path from the hc label `chief.mailbox=<dir>` that `worker_spawn`
  sets; nothing in templates or environment. The worker extension (`extensions/fleet-worker/`)
  acts only in an interactive pi carrying that label, so Raja's sessions and a worker's
  subagents never do.
- The sender is checked twice: the file name must end in the `from` address, and the address
  must be a live fleet terminal. Typed `<hc from=…>` text claiming to be a mailbox worker is
  dropped before the model sees it.
- `assign` and `info` wait for the worker's current work (`followUp`); `answer` and `direction`
  land before its next step (`steer`).
- Typed delivery remains for workers started before this change and refuses any foreground
  that is not an agent, in `worker_tell` and in the takeover announcement.

Tested with a haiku Chief and worker in a throwaway project: both directions, a forged typed
report (dropped unseen), a shell in the fleet (refused, nothing typed), and a Chief takeover.
Live fleets keep their running workers; they switch to the mailbox as new workers are spawned.

## Sources

Read 23 Dec 2026.

- Chief source: `~/dots/.pi/agent/extensions/chief/{index,hc,store}.ts`, `defaults/worker.md`,
  `defaults/policy.md`; `hc --help`, `hc send --help`, `hc events --help` (herdr 0.9.5).
- Claude Code agent teams: Anthropic docs as reported in "How Claude Code agent teams work"
  (roobli.org, 15 Dec 2026); "Agent Teams: How They Work Under the Hood" (claudecodecamp.com,
  19 Feb 2026); "Claude Code Multi-Agent Internals" (wxw328.github.io, 16 Apr 2026);
  quidproquo.cc guide (28 Mar 2026).
- Codex: "Thread Management and Multi-Agent" (deepwiki.com/openai/codex, 11 Dec 2026); "Codex
  Source Dive III: subagents are a thread tree" (luna-shi.github.io, 11 Jun 2026).
- Gemini CLI: geminicli.com docs "Subagents" (8 Jun 2026) and "Remote Subagents" (10 Apr 2026).
- A2A: Google Cloud "A2A protocol" (10 Dec 2026) and the `a2a.v1` reference; AAIF "A2A v1.0
  Builder's Guide" (27 Aug 2026).
- pi-subagents: its README and tool reference in `~/dots/.pi/agent/npm/node_modules/pi-subagents/`.
