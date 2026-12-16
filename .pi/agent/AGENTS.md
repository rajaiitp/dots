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

### Research publication: Markdown paper in `paper/`

The publication-style document: abstract, introduction, methods, results,
discussion and limitations, with figures, tables and citations. It is plain
Markdown that a script writes from the result files. Don't use Quarto or
`.qmd` files.

- Write the text in `paper/template.md`. Put every number there as a named
  placeholder, such as `{{ pod_30 }}`, never as a typed value.
- `paper/build.py` reads the result files and fills the placeholders. Use
  Jinja2 with `StrictUndefined`, so a missing value stops the build. The
  script also draws every figure into `paper/figures/` (SVG or PNG) and
  writes `paper/paper.md`. Never edit `paper.md` by hand; its first line
  says it is generated.
- The build script numbers figures and tables. The template refers to them
  by label, such as `{{ ref.fig_error }}`, never by a typed number. Write
  each caption as its own line: below a figure, above a table.
- Cite with keys such as `[@gneiting2007]`. The build script resolves them
  from `paper/references.bib` and writes the reference list (pandoc's
  `--citeproc` can do this).
- Write math as `$...$` inline and `$$...$$` on its own lines.
- Commit the template, the script, `paper.md` and the figures. The paper
  then reads without a build, and git shows what changed.
- Update it only when a milestone brings a noteworthy improvement that holds
  under the project's evaluation standard. Routine progress goes in the
  tracker only.
- On each update: run the build and check that it finishes without errors
  and leaves no `{{` in `paper.md`. Add a short "Changes since the previous
  version" note that says why the milestone qualifies. Propose a git tag
  `paper-vN`; tag only when the user agrees.
- Make a PDF only when Raja asks, from `paper.md` (for example with pandoc
  and Typst).
- Raja reads `paper.md` in mddog (`mdd`), in a Herdr tab (Ctrl+Shift+M). It
  draws math, figures and tables and redraws on every save. It doesn't show
  image alt text, hence the caption lines. Use only what it draws: `$…$`
  and `$$…$$` math, GFM tables, images on their own line.

## Writing

Write papers, reports, briefs and progress notes for a smart reader from
outside the field who has little time. The reader should get through the
text once, without rereading, and remember its point. Thresholds marked
"default" are rules of thumb; the rest come from published guidance
(sources: `~/Proj/writing-guide/`).

### Structure

- Lead with the answer. The first two sentences of the abstract, the
  introduction and each results section say what was found and whether the
  goal was met. Then one sentence on what follows and where. Method and
  setup come after.
- One topic per paragraph, stated in its first sentence. Keep paragraphs
  under 150 words, never over 250. The abstract is at most 150 words
  (default).
- Argue in connected paragraphs. Use bullets for lists of like items, and
  for briefs and progress notes. Make list items parallel: same form, same
  kind of opening word.
- Use a table for three or more items that share attributes, such as runs
  or settings. Introduce it in the sentence before and say what it shows
  in one sentence after.
- Signpost each turn: from setup to result, from result to explanation, or
  to a contrasting point. The reader's next question works well: "Why did
  the baseline improve? Mostly because ...".
- Subsection headings and captions state the point, not the topic: "Error
  falls with lead time", not "Error by lead time". A caption then gives what
  the reader needs to read the figure: units, groups, n. A paper keeps its
  standard top-level section names.
- Keep reference detail out of the argument's path. Related work comes
  after the idea. Put timestamps, commit hashes, parameter lists, data
  provenance and rule histories in a table or an appendix. Put minor
  caveats in footnotes. A caveat that could change the conclusion stays in
  the text.
- Say in one sentence what evidence would change the conclusion.
- End on the one thing to remember, said plainly.
- Briefs and progress notes: verdict first, numbers second, caveats third.
  One bullet per run or decision, two lines at most. Dates and run ids go
  at the end of the bullet, not the start.

### Explaining

- Define a term in the sentence where the reader first needs it, not in a
  block up front. Then use that one name for it throughout; don't switch
  between "the baseline", "the reference model" and "persistence".
- Spell out each abbreviation at first use. Use at most five in a document
  (default) and coin none. Write out any term used fewer than three times.
- Before a technical section, give the plain version in two or three
  sentences: what goes in, what comes out, and why it should work.
- Give a concrete case before the general claim: one example, one plot,
  one worked day.
- Use an analogy when it makes an idea click, and only for that idea.

### Sentences

- One idea per sentence. Aim for 25 words or fewer and split anything over
  40 (default).
- Keep the verb within eight words of its subject, with no bracket or
  inserted clause in between. "The model, which ..., fails" becomes "The
  model fails. It ...".
- Start a sentence with something the previous one mentioned. End it on
  the point to remember.
- Name who or what acts and make the action a verb: "we tested", "error
  fell", not "the testing of", "a reduction in error occurred".
- Put claim, method, caveat and data source in separate sentences. Use at
  most one semicolon and one pair of brackets per sentence (default).
- Put at most two modifiers before a noun (default). "The two-stage
  monthly-refit hourly demand model" becomes "the hourly demand model,
  refit monthly in two stages".
- Don't start a sentence with a number, a symbol or a code name.

### Numbers

- Say the direction in words, then the rounded size with its interval, and
  name the comparator in the same sentence: "Error fell 12% against the
  naive forecast (interval 8 to 15%)".
- Give a relative change with the values behind it: "fell 12%, from 0.50
  to 0.44".
- Explain a probability as counts: "Of 100 days, the model flags 30, and 24
  of those are real spikes."
- At most two figures per sentence (default). An estimate with its
  interval, or a change with its before and after values, counts as one.
  The rest go in a table.
- A verdict sentence ("the target was met") has no number in it. The
  numbers follow in the next sentence.
- Round effects to two or three significant digits and intervals to one or
  two, in the code that formats inline values.

### Voice and finishing

- Write as you would explain it to a colleague: "we", contractions and the
  short everyday word. Cut words that add nothing. Keep the tone steady,
  with no jokes and no bureaucratic phrasing.
- State a claim plainly and put doubt in its own sentence, labelled as
  untested: "The effect holds in both years. Why is less clear: the
  explanation in Section 5 is untested." Don't soften every claim with
  "may" or "might".
- Before handing over, read only the first sentence of each paragraph. They
  alone should tell the story; if not, reorder. Then remove draft leftovers:
  typos, cut-off headings, unexplained shorthand and notes to self.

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
