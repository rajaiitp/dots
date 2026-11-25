# Missions: {{name}}

status: draft
<!-- While "draft", the Chief asks before spawning. Set to "active" when ready. -->

What this fleet works on, in priority order. The Chief re-reads this before every turn.

## 1. (first mission)

- Repo / folder: `~/Projects/{{name}}`. Its `AGENTS.md` and `PLAN.md` are binding for
  every worker there.
- Goal: (what Raja wants, in one or two sentences)
- Fleet shape: (how many workers, which model, suggested parallel tracks)
- Each worker gets its own git worktree and branch.
- Good find: (what a valuable result looks like)
- Avoid: (what Raja does not want)

## Standing preferences

- **Merging:** after reviewing the diff and seeing tests pass, the Chief may merge a
  worker's branch into local `main` (Tier B: mention it in the next brief). Never push.
- Keep reports short: numbers first, caveats second.
