// Find a markdown file in the focused terminal's repo (else its folder) and open it in
// plannotator-tui for review, in a new tab named after the file (annotate's bin/annotate-tab);
// Send goes to that terminal's agent. Opened with `m` in the Annotate menu (Ctrl+Shift+A);
// Ctrl+Shift+M now reads Markdown in mddog (md-view). Most recently changed files come first
// until you type; then a fuzzy match on the path, file names first.
// Type to filter · ↑/↓ (ctrl+n/p) to move · Enter to review · Esc to close.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { theme, props, closeOverlay, focused, spaces, panes, exec, notify, home, appHome } from "herdr";

const ROW = 30;
const LIST = 360;
const MAX = 5000;

// Every query word must appear in order in the path; matches in the file name, at word
// starts and in runs score higher. -1 when it doesn't match.
function score(words, path) {
  const s = path.toLowerCase();
  const name = s.slice(s.lastIndexOf("/") + 1);
  let total = 0;
  for (const q of words) {
    let qi = 0, sc = 0, last = -2;
    for (let i = 0; i < s.length && qi < q.length; i++) {
      if (s[i] !== q[qi]) continue;
      sc += i === last + 1 ? 4 : 1;
      if (i === 0 || "/-_. ".includes(s[i - 1])) sc += 3;
      last = i;
      qi++;
    }
    if (qi < q.length) return -1;
    total += sc + (name.includes(q) ? 25 : s.includes(q) ? 10 : 0);
  }
  return total - s.length * 0.02;
}

async function annotate(file, terminal, cwd) {
  try {
    const tab = file.split("/").pop();
    const r = await exec(`${appHome()}/mods/annotate/bin/annotate-tab`, [tab, "open", file, "--terminal", terminal], { cwd: cwd ?? undefined, timeout: 30000 });
    if (r.code === 0) return;
    const why = (r.stderr || r.stdout).trim().split("\n").filter(Boolean).slice(-3).join("\n");
    notify({ title: "Annotate failed", body: why || `exit ${r.code}`, level: "error" });
  } catch (e) {
    notify({ title: "Annotate failed", body: `annotate-tab didn't start: ${e?.message ?? e}`, level: "error" });
  }
}

export default class MdPicker extends View {
  init(_props, cx) {
    const f = focused();
    const machine = spaces().find((s) => s.id === f?.space)?.machine ?? null;
    this.terminal = !machine && f?.terminal && !f.terminal.includes("/") ? f.terminal : null;
    this.cwd = f?.cwd ?? panes().find((p) => p.focused)?.cwd ?? null;
    this.app = panes().find((p) => p.terminal && p.terminal === f?.terminal)?.app ?? null;
    this.files = [];
    this.root = null;
    this.state = this.terminal ? "loading" : machine ? "remote" : "none";
    this.at = 0;
    this.top = 0;
    this.query = "";
    this.input = InputState.new({ placeholder: "Find a markdown file…" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value(); this.at = 0; this.top = 0; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.open(this.matches()[this.at]));
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
    this.handle = cx.focus_handle();
    if (this.state === "loading") cx.spawn(async (cx) => { await this.load(); cx.notify(); });
  }

  async load() {
    const cwd = this.cwd || home();
    try {
      const git = await exec("git", ["-C", cwd, "rev-parse", "--show-toplevel"], { timeout: 5000 });
      const repo = git.code === 0;
      this.root = repo ? git.stdout.trim() : cwd;
      // Outside a repo nothing is ignored, so keep the walk shallow (a home folder is big).
      const depth = repo ? [] : ["--max-depth", this.root === home() ? "3" : "6"];
      const r = await exec("rg", ["--files", "--hidden", "--sortr", "modified",
        "--iglob", "*.md", "--iglob", "*.markdown", "--iglob", "*.mdx",
        "--glob", "!.git/", "--glob", "!node_modules/", ...depth], { cwd: this.root, timeout: 20000 });
      this.files = r.stdout.split("\n").filter(Boolean).slice(0, MAX);
      this.state = this.files.length ? "ready" : "empty";
    } catch (e) {
      this.state = "error";
      this.error = String(e?.message ?? e);
    }
  }

  matches() {
    const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return this.files;
    return this.files.map((p) => [score(words, p), p]).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]).map(([, p]) => p);
  }

  open(rel) {
    if (!rel || !this.terminal) return;
    closeOverlay(props().overlay);
    annotate(`${this.root}/${rel}`, this.terminal, this.root);
  }

  render() {
    const t = theme();
    const list = this.matches();
    const n = Math.floor(LIST / ROW);
    this.at = Math.max(0, Math.min(this.at, list.length - 1));
    if (this.at < this.top) this.top = this.at;
    if (this.at >= this.top + n) this.top = this.at - n + 1;
    this.top = Math.max(0, Math.min(this.top, Math.max(0, list.length - n)));
    const h = home();
    const short = (d) => (d && d.startsWith(`${h}/`) ? `~${d.slice(h.length)}` : d ?? "");
    const message = {
      loading: "Listing markdown files…",
      empty: "No markdown files here.",
      none: "Focus a terminal first: the review sends to its agent.",
      remote: "Only terminals on this computer for now.",
      error: `Couldn't list files: ${this.error}`,
    }[this.state] ?? (list.length ? null : "No match.");

    const row = (rel, i) => {
      const cut = rel.lastIndexOf("/");
      const on = i === this.at;
      return h_flex().id(`md-${rel}`).h(ROW).flex_none().px(10).gap(10).items_center().rounded(7).cursor_pointer()
        .when(on, (el) => el.bg(t.hover))
        .hover((s) => s.bg(t.hover))
        .on_click(() => this.open(rel))
        .child(svg("mods/workspace-chrome/file-text.svg").size(14).flex_none().text_color(on ? t.foreground : t.dim))
        .child(div().flex_none().text_color(t.foreground).child(rel.slice(cut + 1)))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(cut > 0 ? rel.slice(0, cut) : ""));
    };

    return v_flex().id("md-picker").track_focus(this.handle).size_full().min_h(0).p(16).gap(10).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        const k = e.key, ctrl = e.modifiers.control;
        if (k === "escape") return closeOverlay(props().overlay);
        if (k === "down" || (ctrl && (k === "n" || k === "j"))) this.at = Math.min(this.at + 1, list.length - 1);
        else if (k === "up" || (ctrl && (k === "p" || k === "k"))) this.at = Math.max(this.at - 1, 0);
        else if (k === "pagedown") this.at = Math.min(this.at + n, list.length - 1);
        else if (k === "pageup") this.at = Math.max(this.at - n, 0);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().items_center().gap(8)
        .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Review a markdown file"))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(this.root ? short(this.root) : ""))
        .child(div().text_size(11).text_color(t.dim).child(this.state === "ready" ? `${list.length} of ${this.files.length}` : "")))
      .child(h_flex().h(36).flex_none().px(10).gap(8).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background)
        .child(svg("mods/workspace-chrome/search.svg").size(15).text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
      .child(v_flex().id("md-list").h(LIST).flex_none().min_h(0).overflow_hidden()
        .on_scroll_wheel((e, cx) => {
          const step = e.delta.y < 0 ? 1 : e.delta.y > 0 ? -1 : 0;
          this.top = Math.max(0, Math.min(this.top + step, Math.max(0, list.length - n)));
          this.at = Math.max(this.top, Math.min(this.at, this.top + n - 1));
          cx.notify();
        })
        .when(Boolean(message), (el) => el.child(div().px(10).py(8).text_color(t.dim).child(message)))
        .children(list.slice(this.top, this.top + n).map((rel, j) => row(rel, this.top + j))))
      .child(h_flex().text_size(11).text_color(t.dim).gap(14)
        .child(div().flex_1().child(this.terminal ? `Send goes to ${this.app ?? "the terminal (copies: no agent)"} · ${this.terminal}` : ""))
        .child("↑↓ move · Enter review · Esc close"));
  }
}
