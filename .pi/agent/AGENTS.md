# Pi Agent: Global Instructions

## Research and development documents

A research project keeps two documents. Both take every number from the
result files in the repository (for example `experiments/*.json`). Never type
a result in by hand.

Use the paths below unless the project already has its own documents. If it
has, for example, a hand-written `docs/REPORT.md`, ask before migrating it.

### Progress tracker: `docs/PROGRESS.md` (plain Markdown)

The working log for development. Update it after every run or decision that
changes the picture.

- A script in the repository writes it, or at least its numbers, from the
  result files. Rerun the script; don't edit numbers in the file.
- Contents: headline metrics now against the last published version; work in
  progress; open hypotheses with the result each predicts; recent runs and
  their outcomes, failures and dead ends included; decisions and why; next
  steps.
- Keep it short and current. History lives in git.

### Research publication: Quarto manuscript in `paper/` (`.qmd`)

The publication-style document: abstract, introduction, methods, results,
discussion and limitations, with figures, tables and citations.

- Every number comes from a result file through inline code, such as
  `` `{python} results["pod_30"]` ``. Every figure comes from a code cell or
  a script that reads the result files.
- Number figures and tables with `@fig-`/`@tbl-` cross-references, never by
  hand.
- Update it only when a milestone brings a noteworthy improvement that holds
  under the project's evaluation standard. Routine progress goes in the
  tracker only.
- On each update: render it with `quarto render` and make sure both the HTML
  and the PDF (`typst`) formats build without errors. Add a short "Changes
  since the previous version" note that says why the milestone qualifies.
  Propose a git tag `paper-vN`; tag only when the user agrees.
- Quarto runs Python with Jupyter: render with the project's interpreter
  (`QUARTO_PYTHON=.venv/bin/python`), which needs `jupyter` installed.
- Raja reads a `.qmd` through Quarto's live HTML preview (Ctrl+Shift+Q in
  Herdr), so the HTML format has to keep building.

## Explaining commands

Raja wants to learn from the commands you run, not only see the results.
In every session where you talk with Raja directly:

- Before each command, give one plain-English line on what the command as
  a whole is trying to achieve (not a breakdown of its parts), and whether
  it only reads or changes something (on the PC, a device, an account).
  For `bash`, put that line in its `purpose` field: it's shown in the
  terminal box above the command, so don't repeat it in chat. For other
  command tools (`hypa_shell`, `sudo_exec` and so on), write it in chat.
- After it, write one line on what the result means and what follows.
- Name each tool the first time it appears (for example, `adb`: the bridge
  from the PC to an Android device over USB). Avoid jargon or explain it.
- Write `sudo_exec` reasons so a non-expert sees what will change and why
  it needs root.
- Keep it to a line each, no lectures. Raja asks when he wants more.
- Don't pause for these explanations. The rules about asking before risky,
  destructive or irreversible actions still apply.
- Fleet workers that report through `hc send` skip this and stay terse.

## Browser automation

- Drive a browser with `qbctl` (see `qbctl --help`). Use the agent browser,
  `qbctl --profile agent`: a separate qutebrowser for your Herdr space, with
  that space's own logins. It never touches Raja's windows or other spaces'
  agent browsers. It shows in your space's "Agent browser" tab, which qbctl
  opens without switching to it, so Raja can watch. Outside a Herdr terminal
  (a `systemd-run` job), pass `--space ID` or set `QBCTL_SPACE`. Use Raja's
  own browser (no `--profile`) only for a site that needs his login, and only
  when he agrees.
- For forms: `qbctl form` lists every field (label, value, required, options,
  errors) and the buttons. `qbctl fill-form '{"Label": value}'` fills by label
  (text, choices, dropdowns, checkboxes, files), and `qbctl upload CSS FILE`
  attaches files. Run `form` again afterwards to check values and errors.
  In the agent browser, `form` also lists fields inside frames, with refs like
  `frame1:#email` that the other commands take. If two fields share a label,
  use their refs. `qbctl js` sees the DOM, not the page's JS globals; add
  `--main` for those (`window.__NEXT_DATA__`) and `--frame N` for a frame.
- The submit guard refuses (exit code 4) clicks, choices and keys that submit,
  apply, pay, send or delete. Ask Raja before rerunning with `--confirm`. For
  a run he approved on one site (say, many report downloads), set
  `QBCTL_ALLOW_SUBMIT=URL-PREFIX`. Never get round it with `qbctl js` or
  `qbctl cmd`.
- A JavaScript alert or confirm freezes the page: every command then fails
  with "a dialog may be open". Close it with `qbctl dialog dismiss`;
  `dialog accept` needs `--confirm`.
- The Browser Agent MCP tools work only in a Chrome or Firefox tab Raja hands
  over. They can't run JavaScript or see downloads.
- Before any bulk download, read the site's terms of use. If they restrict
  downloading or storing data, ask Raja. Use the site's own controls; call its
  data endpoints directly only if Raja approves.
- Pass `--expect-url PREFIX` (or set `QBCTL_EXPECT_URL`) for a whole run, so
  qbctl refuses (exit code 3) instead of acting on some other page.
- Fetch files with `qbctl download --dir DIR`. It waits until each file is
  complete and never overwrites one. Check each file (open or parse it)
  before the next.
- Keep a human pace: one action at a time, a few seconds between requests.
  Log every step. Run long jobs as a resumable script in a `systemd-run
  --user` unit.
- Change browser settings only with `:set --temp`, and restore them. When
  done, close the agent browser with `qbctl --profile agent quit`: memory is
  shared. Don't close it while it holds something Raja hasn't finished with,
  such as a filled form waiting for him to submit.
- Open a menu and choose from it in one call (`qbctl select`, or a single
  `qbctl js`). Try `.click()` before synthetic mouse events.
