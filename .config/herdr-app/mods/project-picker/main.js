// Open a project from ~/Projects as a space (Ctrl+Shift+N; keys.json "mod.open:project-picker").
// Lists the project folders, open ones first, then the most recently changed. Enter goes to
// the project's space if one is open, else opens a new space there with pi. Typing a name no
// folder has offers to create it: a folder with git (main) and a README, then a space with pi.
// Type to filter · ↑/↓ (ctrl+n/p) to move · Enter to open · Esc to close.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { theme, props, closeOverlay, spaces, panes, exec, run, notify, home } from "herdr";

const ROOT = "Projects"; // under home
const AGENT = ["pi"];
const ROW = 30;
const LIST = 360;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

// Every query word must appear in order in the name; runs and word starts score higher.
function score(words, name) {
  const s = name.toLowerCase();
  let total = 0;
  for (const q of words) {
    let qi = 0, sc = 0, last = -2;
    for (let i = 0; i < s.length && qi < q.length; i++) {
      if (s[i] !== q[qi]) continue;
      sc += i === last + 1 ? 4 : 1;
      if (i === 0 || "-_. ".includes(s[i - 1])) sc += 3;
      last = i;
      qi++;
    }
    if (qi < q.length) return -1;
    total += sc + (s.startsWith(q) ? 30 : s.includes(q) ? 10 : 0);
  }
  return total - s.length * 0.05;
}

// The space working in a folder: one named after it, else one whose terminals are in it.
function spaceFor(dir) {
  const ps = panes();
  const inside = (p) => p && (p === dir || p.startsWith(`${dir}/`));
  const local = spaces().filter((s) => !s.machine);
  const tabsOf = (s) => new Set((s.tabs ?? []).map((t) => t.id));
  const name = dir.split("/").pop();
  const holds = (s) => inside(s.folder) || ps.some((p) => tabsOf(s).has(p.tab) && inside(p.cwd));
  return local.find((s) => s.name === name && holds(s)) ?? local.find(holds) ?? null;
}

const ago = (ms) => {
  const m = Math.max(0, Date.now() - ms) / 60000;
  return m < 60 ? `${Math.max(1, Math.round(m))}m` : m < 1440 ? `${Math.round(m / 60)}h` : m < 43200 ? `${Math.round(m / 1440)}d` : `${Math.round(m / 43200)}mo`;
};

export default class ProjectPicker extends View {
  init(_props, cx) {
    this.root = `${home()}/${ROOT}`;
    this.projects = []; // { name, dir, at }
    this.state = "loading";
    this.busy = false;
    this.at = 0;
    this.top = 0;
    this.query = "";
    this.input = InputState.new({ placeholder: "Open or create a project…" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value(); this.at = 0; this.top = 0; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.open(this.rows()[this.at], cx));
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
    this.handle = cx.focus_handle();
    cx.spawn(async (cx) => { await this.load(); cx.notify(); });
  }

  async load() {
    try {
      const r = await exec("find", [this.root, "-mindepth", "1", "-maxdepth", "1", "-type", "d", "-not", "-name", ".*", "-printf", "%T@\t%f\n"], { timeout: 10000 });
      this.projects = r.stdout.split("\n").filter(Boolean).map((line) => {
        const [t, name] = line.split("\t");
        return { name, dir: `${this.root}/${name}`, at: Number(t) * 1000 };
      });
      this.state = "ready";
    } catch (e) {
      this.state = "error";
      this.error = String(e?.message ?? e);
    }
  }

  rows() {
    const q = this.query.trim();
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = this.projects.map((p) => ({ ...p, kind: "project", space: spaceFor(p.dir) }));
    let out;
    if (!words.length) {
      out = list.sort((a, b) => (Boolean(b.space) - Boolean(a.space)) || b.at - a.at);
    } else {
      out = list.map((p) => [score(words, p.name), p]).filter(([s]) => s >= 0)
        .sort((a, b) => b[0] - a[0] || (Boolean(b[1].space) - Boolean(a[1].space))).map(([, p]) => p);
    }
    if (q && !this.projects.some((p) => p.name.toLowerCase() === q.toLowerCase())) {
      const create = { kind: "create", name: q, valid: NAME_RE.test(q) };
      // An exact-ish match stays first; otherwise creating is the obvious choice.
      if (out.length && out[0].name.toLowerCase().startsWith(q.toLowerCase())) out.push(create);
      else out.unshift(create);
    }
    return out;
  }

  close() {
    closeOverlay(props().overlay);
  }

  open(row, cx) {
    if (!row || this.busy) return;
    if (row.kind === "project") {
      this.close();
      if (row.space) run("space.select", { id: row.space.id });
      else run("space.new", { name: row.name, folder: row.dir, argv: AGENT });
      return;
    }
    if (!row.valid) {
      notify({ title: "Projects", body: "Use letters, digits, . _ - (no spaces or slashes).", level: "warning" });
      return;
    }
    this.busy = true;
    cx?.notify();
    const dir = `${this.root}/${row.name}`;
    cx.spawn(async (cx) => {
      try {
        // git init creates the folder; refuse one that appeared meanwhile.
        const r = await exec("sh", ["-c", [
          'set -e; [ ! -e "$2" ] || { echo "$2 already exists" >&2; exit 1; }',
          'git init -q -b main "$2"',
          'printf "# %s\\n" "$1" > "$2/README.md"',
          'git -C "$2" add README.md',
          'git -C "$2" commit -q -m "Start $1"',
        ].join("; "), "sh", row.name, dir], { timeout: 20000 });
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `exit ${r.code}`);
        this.close();
        run("space.new", { name: row.name, folder: dir, argv: AGENT });
      } catch (e) {
        this.busy = false;
        notify({ title: "Couldn't create project", body: String(e?.message ?? e), level: "error" });
        cx.notify();
      }
    });
  }

  render(cx) {
    const t = theme();
    const list = this.rows();
    const n = Math.floor(LIST / ROW);
    this.at = Math.max(0, Math.min(this.at, list.length - 1));
    if (this.at < this.top) this.top = this.at;
    if (this.at >= this.top + n) this.top = this.at - n + 1;
    this.top = Math.max(0, Math.min(this.top, Math.max(0, list.length - n)));
    const message = { loading: "Listing projects…", error: `Couldn't list ${this.root}: ${this.error}` }[this.state]
      ?? (list.length ? null : this.query ? null : `No folders in ~/${ROOT} yet. Type a name to create one.`);

    const row = (r, i) => {
      const on = i === this.at;
      const base = h_flex().id(`pp-${r.kind}-${r.name}`).h(ROW).flex_none().px(10).gap(10).items_center().rounded(7).cursor_pointer()
        .when(on, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.open(r, cx));
      if (r.kind === "create") {
        return base
          .child(svg("mods/workspace-chrome/folder-plus.svg").size(14).flex_none().text_color(r.valid ? t.accent : t.dim))
          .child(div().flex_1().min_w(0).truncate().text_color(r.valid ? t.foreground : t.dim)
            .child(this.busy ? `Creating ${r.name}…` : r.valid ? `Create project “${r.name}”` : `“${r.name}” isn't a valid folder name`))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(r.valid ? "git + README + pi" : ""));
      }
      return base
        .child(svg("mods/workspace-chrome/folder.svg").size(14).flex_none().text_color(r.space ? t.accent : t.dim))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(r.name))
        .child(div().flex_none().text_size(11).text_color(r.space ? t.accent : t.dim).child(r.space ? "open" : ago(r.at)));
    };

    return v_flex().id("project-picker").track_focus(this.handle).size_full().min_h(0).p(16).gap(10).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        const k = e.key, ctrl = e.modifiers.control;
        if (k === "escape") return this.close();
        if (k === "down" || (ctrl && (k === "n" || k === "j"))) this.at = Math.min(this.at + 1, list.length - 1);
        else if (k === "up" || (ctrl && (k === "p" || k === "k"))) this.at = Math.max(this.at - 1, 0);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().items_center().gap(8)
        .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Projects"))
        .child(div().flex_1().text_size(11.5).text_color(t.dim).child(`~/${ROOT}`))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(h_flex().h(36).flex_none().px(10).gap(8).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background)
        .child(svg("mods/workspace-chrome/search.svg").size(15).text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
      .child(v_flex().id("pp-list").h(LIST).flex_none().min_h(0).overflow_hidden()
        .on_scroll_wheel((e, cx) => {
          const step = e.delta.y < 0 ? 1 : e.delta.y > 0 ? -1 : 0;
          this.top = Math.max(0, Math.min(this.top + step, Math.max(0, list.length - n)));
          this.at = Math.max(this.top, Math.min(this.at, this.top + n - 1));
          cx.notify();
        })
        .when(Boolean(message), (el) => el.child(div().px(10).py(8).text_color(t.dim).child(message)))
        .children(list.slice(this.top, this.top + n).map((r, j) => row(r, this.top + j))))
      .child(h_flex().text_size(11).text_color(t.dim)
        .child(div().flex_1().child("Enter: go to its space, or open one with pi"))
        .child("↑↓ move"));
  }
}
