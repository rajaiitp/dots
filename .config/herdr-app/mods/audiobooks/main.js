// Audiobooks: a native front end for the local audiobook-browser app (~/audiobook-browser,
// http://localhost:13380) in a Herdr tab. Ctrl+Shift+Y (keys.json: tab.new {mod: "audiobooks"}).
//
// Browse or search the free sources (LibriVox, archive.org, your feeds), open a book and
// "Add to Audiobookshelf": the app downloads it into the library. The strip at the bottom
// follows downloads (polling /api/jobs every 2 s while one is queued or running) and a
// notification says when one finishes. The "audiobookbay" source (a torrent index for pirated
// audiobooks) is left out on purpose.
//
// Covers: image() only reads files under ~/.config/herdr-app, so they are cached (curl) in
// ~/.config/herdr-app/data/audiobooks-covers/<hash>.jpg; outside mods/ so writing them
// doesn't hot-reload the mod. A book without a cover gets its title's initial.
//
// Keys: ←↓↑→ or hjkl move · Enter open · / or Ctrl+F search · Tab/Shift+Tab or ] / [ source
//       n / p next / previous page · r reload · a add (in a book) · Esc back, then close the tab.
// Props (optional, tab.new {mod: "audiobooks", props}): { source, book } opens that source / book id.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextView, ScrollHandle } from "gpui-base";
import { theme, props, panes, run, exec, notify, appHome, checking, settings } from "herdr";
import * as fs from "fs/promises";

const API = "http://localhost:13380";
const EXCLUDED_SOURCES = new Set(["audiobookbay"]);
const COVER_DIR = "data/audiobooks-covers"; // relative to appHome(), as image() wants it
const DOWN_MESSAGE = "audiobook-browser isn't running: systemctl --user start audiobook-browser";
const ACTIVE = new Set(["queued", "running"]);
const CARD = 156;   // card width; the cover is CARD - 2 * CARD_PAD square
const CARD_PAD = 6;
const GAP = 14;
const PAD = 16;
const CLEAR = "#00000000";

// Downloads every missing cover in parallel: args are the folder, then name/url pairs.
const FETCH_COVERS = `dir="$1"; shift; mkdir -p "$dir"
while [ $# -gt 1 ]; do
  f="$dir/$1"; u="$2"; shift 2
  [ -s "$f" ] && continue
  ( curl -sfL --max-time 20 -o "$f.part" "$u" && mv "$f.part" "$f" || rm -f "$f.part" ) &
done
wait`;

const enc = encodeURIComponent;

// A stable file name for a cover URL (two 32-bit FNV-style hashes).
function coverName(url) {
  let a = 0x811c9dc5, b = 0x9747b28c;
  for (let i = 0; i < url.length; i++) {
    const c = url.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}.jpg`;
}

// JSON from the app. A refused connection throws with `down` set; an HTTP error throws
// FastAPI's `detail` ("LibriVox: timed out").
async function api(path, options) {
  let r;
  try {
    r = await fetch(`${API}${path}`, options);
  } catch (e) {
    const err = new Error(String(e?.message ?? e));
    err.down = true;
    throw err;
  }
  if (!r.ok) {
    let detail = `HTTP ${r.status}`;
    try {
      const body = await r.json();
      if (body?.detail) detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      // keep the status
    }
    throw new Error(detail);
  }
  return r.json();
}

const errorText = (e) => (e?.down ? DOWN_MESSAGE : String(e?.message ?? e));

export default class Audiobooks extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.sources = [];        // [{id, name}], without EXCLUDED_SOURCES
    this.sourceAt = 0;
    this.books = [];          // the shown page of BookSummary
    this.page = 1;
    this.query = "";
    this.cache = new Map();   // "source|query|page" -> books
    this.loading = true;
    this.error = null;
    this.down = false;        // the app doesn't answer
    this.req = 0;             // the newest page request; older answers are dropped
    this.at = 0;              // selected card
    this.cols = 4;
    this.detail = null;       // { summary, book, loading, error, adding }
    this.jobs = [];
    this.jobStatus = new Map(); // job id -> last seen status, to notice finishes
    this.poll = null;
    this.polling = false;
    this.openedAt = Date.now() / 1000;
    this.covers = new Set();    // cover files on disk
    this.coverTried = new Set();
    this.config = null;
    this.searchFocused = false;
    this.paneFocused = false;
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "Search titles and authors…" });
    this.input.on("submit", (_e, cx) => {
      this.query = this.input.value().trim();
      this.handle.focus();
      this.load(cx, 1);
    });
    this.input.on("focus", (_e, cx) => { this.searchFocused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.searchFocused = false; cx.notify(); });
    if (checking()) return;
    cx.spawn(async (cx) => { await this.start(cx, p.source ?? null, p.book ?? null); cx.notify(); });
  }

  source() {
    return this.sources[this.sourceAt] ?? null;
  }

  async start(cx, wantSource, wantBook) {
    this.loading = true;
    this.error = null;
    cx.notify();
    await this.readCovers();
    try {
      const list = await api("/api/sources");
      this.sources = list.filter((s) => !EXCLUDED_SOURCES.has(s.id));
      this.config = await api("/api/config").catch(() => null);
      this.down = false;
    } catch (e) {
      this.loading = false;
      this.fail(e);
      return;
    }
    const i = this.sources.findIndex((s) => s.id === wantSource);
    if (i >= 0) this.sourceAt = i;
    this.refreshJobs(cx);
    if (wantBook != null && this.source()) this.openBook({ source: this.source().id, id: String(wantBook), title: "", authors: [] }, cx);
    await this.fetchBooks(cx, 1);
  }

  fail(e) {
    if (e?.down) this.down = true;
    else this.error = errorText(e);
  }

  load(cx, page, fresh = false) {
    cx.spawn(async (cx) => { await this.fetchBooks(cx, page, fresh); cx.notify(); });
  }

  reload(cx) {
    if (!this.sources.length) cx.spawn(async (cx) => { await this.start(cx, null, null); cx.notify(); });
    else this.load(cx, this.page, true);
  }

  async fetchBooks(cx, page, fresh = false) {
    const source = this.source();
    if (!source) { this.loading = false; return; }
    const req = ++this.req;
    const key = `${source.id}|${this.query}|${page}`;
    let books = fresh ? null : this.cache.get(key);
    if (!books) {
      this.loading = true;
      this.error = null;
      cx.notify();
      try {
        books = await api(`/api/books?source=${enc(source.id)}&page=${page}${this.query ? `&q=${enc(this.query)}` : ""}`);
        this.cache.set(key, books);
      } catch (e) {
        if (req !== this.req) return;
        this.loading = false;
        this.books = [];
        this.fail(e);
        return;
      }
      if (req !== this.req) return;
    }
    this.loading = false;
    this.down = false;
    this.error = null;
    this.books = books;
    this.page = page;
    this.at = 0;
    this.scroll.scroll_to_item(0);
    cx.notify();
    await this.fetchCovers(cx, books);
  }

  async readCovers() {
    try {
      const names = await fs.readdir(`${appHome()}/${COVER_DIR}`);
      this.covers = new Set(names.filter((n) => n.endsWith(".jpg")));
    } catch {
      // no folder yet
    }
  }

  async fetchCovers(cx, books) {
    const want = [];
    for (const b of books) {
      if (!b.cover_url) continue;
      const name = coverName(b.cover_url);
      if (this.covers.has(name) || this.coverTried.has(name)) continue;
      this.coverTried.add(name);
      want.push(name, b.cover_url);
    }
    if (!want.length) return;
    try {
      await exec("sh", ["-c", FETCH_COVERS, "sh", `${appHome()}/${COVER_DIR}`, ...want], { timeout: 60000 });
    } catch {
      // whatever arrived still shows
    }
    await this.readCovers();
    cx.notify();
  }

  switchSource(by, cx) {
    const n = this.sources.length;
    if (!n) return;
    this.sourceAt = (((this.sourceAt + by) % n) + n) % n;
    this.selectSource(this.sourceAt, cx);
  }

  selectSource(i, cx) {
    this.sourceAt = i;
    this.detail = null;
    this.books = [];
    this.load(cx, 1);
  }

  turnPage(by, cx) {
    if (this.loading || !this.source()) return;
    if (by < 0 && this.page <= 1) return;
    if (by > 0 && !this.books.length) return;
    this.load(cx, this.page + by);
  }

  move(dx, dy) {
    const n = this.books.length;
    if (!n) return;
    let at = this.at + dx + dy * this.cols;
    if (dy !== 0 && (at < 0 || at >= n)) at = this.at; // stay in the column at the edges
    this.at = Math.max(0, Math.min(at, n - 1));
    this.scroll.scroll_to_item(Math.floor(this.at / this.cols));
  }

  focusSearch() {
    this.detail = null;
    this.input.focus();
    this.input.set_selected_range({ start: 0, end: this.input.value().length });
  }

  back() {
    this.detail = null;
    this.handle.focus();
    this.scroll.scroll_to_item(Math.floor(this.at / this.cols));
  }

  openBook(summary, cx) {
    const d = { summary, book: null, loading: true, error: null, adding: false };
    this.detail = d;
    this.handle.focus();
    cx.spawn(async (cx) => {
      try {
        d.book = await api(`/api/book?source=${enc(summary.source)}&id=${enc(summary.id)}`);
      } catch (e) {
        d.error = errorText(e);
      }
      d.loading = false;
      cx.notify();
      if (d.book) await this.fetchCovers(cx, [d.book]);
    });
  }

  jobFor(b) {
    return b ? this.jobs.find((j) => j.source === b.source && j.book_id === b.id) ?? null : null;
  }

  // POST /api/add: the app downloads the book into the Audiobookshelf library.
  add(cx) {
    const d = this.detail;
    const b = d?.book;
    if (!b || d.adding || b.in_library || ACTIVE.has(this.jobFor(b)?.status)) return;
    d.adding = true;
    cx.spawn(async (cx) => {
      try {
        const job = await api(`/api/add?source=${enc(b.source)}&id=${enc(b.id)}`, { method: "POST" });
        this.jobs = [job, ...this.jobs.filter((j) => j.id !== job.id)];
        this.jobStatus.set(job.id, job.status);
        if (job.status === "exists") {
          b.in_library = true;
          notify({ title: "Audiobooks", body: `“${job.title}” is already in your library.`, level: "info" });
        } else {
          this.startPolling(cx);
        }
      } catch (e) {
        notify({ title: "Audiobooks", body: `Couldn't add “${b.title}”: ${errorText(e)}`, level: "error" });
      }
      d.adding = false;
      cx.notify();
    });
  }

  startPolling(cx) {
    if (!this.poll) this.poll = cx.timer.every(2000, (cx) => this.refreshJobs(cx));
  }

  stopPolling() {
    this.poll?.cancel();
    this.poll = null;
  }

  refreshJobs(cx) {
    if (this.polling) return;
    this.polling = true;
    cx.spawn(async (cx) => {
      try {
        const jobs = await api("/api/jobs");
        for (const job of jobs) {
          const before = this.jobStatus.get(job.id);
          if (ACTIVE.has(before) && !ACTIVE.has(job.status)) this.finished(job);
          this.jobStatus.set(job.id, job.status);
        }
        this.jobs = jobs;
        if (jobs.some((j) => ACTIVE.has(j.status))) this.startPolling(cx);
        else this.stopPolling();
      } catch {
        this.stopPolling();
      }
      this.polling = false;
      cx.notify();
    });
  }

  finished(job) {
    const b = this.detail?.book;
    if (b && b.source === job.source && b.id === job.book_id && job.status !== "failed") b.in_library = true;
    if (job.status === "done") notify({ title: "Added to Audiobookshelf", body: job.title, level: "success" });
    else if (job.status === "exists") notify({ title: "Audiobooks", body: `“${job.title}” is already in your library.`, level: "info" });
    else notify({ title: "Audiobook download failed", body: `${job.title}: ${job.error ?? "unknown error"}`, level: "error" });
  }

  // Esc on the grid: close this tab (Herdr asks first if it's the space's last tab).
  closeTab() {
    const p = props();
    const mine = panes().find((x) => x.pane === p?.pane) ?? panes().find((x) => x.mod === "audiobooks" && x.focused);
    if (mine) run("tab.close", { id: mine.tab });
  }

  // Take the keyboard when this tab's pane gets focus (not while hidden in the background).
  followPaneFocus() {
    const p = props();
    const now = Boolean(panes().find((x) => x.pane === p?.pane)?.focused);
    if (now && !this.paneFocused && !this.searchFocused) this.handle.focus();
    this.paneFocused = now;
  }

  key(e, cx) {
    const k = e.key, ctrl = e.modifiers.control, shift = e.modifiers.shift;
    const ch = e.key_char;
    if (ctrl && k === "f") this.focusSearch();
    else if (k === "tab" && !ctrl) this.switchSource(shift ? -1 : 1, cx);
    else if (this.searchFocused) {
      if (k === "escape" || k === "down") this.handle.focus();
      else return;
    } else if (ctrl || e.modifiers.alt) return;
    else if (k === "/" || ch === "/") this.focusSearch();
    else if (k === "]" || ch === "]") this.switchSource(1, cx);
    else if (k === "[" || ch === "[") this.switchSource(-1, cx);
    else if (this.detail) {
      if (k === "escape" || k === "backspace") this.back();
      else if (k === "a") this.add(cx);
      else return;
    } else {
      if (k === "escape") return this.closeTab();
      if (k === "left" || k === "h") this.move(-1, 0);
      else if (k === "right" || k === "l") this.move(1, 0);
      else if (k === "up" || k === "k") this.move(0, -1);
      else if (k === "down" || k === "j") this.move(0, 1);
      else if (k === "enter" && this.books[this.at]) this.openBook(this.books[this.at], cx);
      else if (k === "n" || k === "pagedown") this.turnPage(1, cx);
      else if (k === "p" || k === "pageup") this.turnPage(-1, cx);
      else if (k === "r") this.reload(cx);
      else return;
    }
    cx.stop_propagation();
    cx.notify();
  }

  render(cx) {
    const t = theme();
    this.followPaneFocus();
    const jobs = this.jobs.filter((j) => ACTIVE.has(j.status) || (j.finished ?? 0) >= this.openedAt).slice(0, 4);
    return v_flex().id("audiobooks").track_focus(this.handle).size_full().min_h(0).bg(t.background)
      .text_size(13).text_color(t.foreground)
      .on_size_change((size, cx) => {
        // Sizes come in window pixels; element sizes are scaled by the app zoom.
        const width = size.width / (settings().zoom || 1);
        const cols = Math.max(1, Math.floor((width - 2 * PAD + GAP) / (CARD + GAP)));
        if (cols !== this.cols) { this.cols = cols; cx.notify(); }
      })
      .on_key_down((e, cx) => this.key(e, cx))
      .child(this.header(t))
      .child(this.detail ? this.detailView(t) : this.gridView(t))
      .when(jobs.length > 0, (el) => el.child(this.jobsStrip(t, jobs)))
      .child(this.footer(t));
  }

  spinner(t, size = 13) {
    return svg("mods/workspace-chrome/spinner.svg").size(size).flex_none().text_color(t.dim).spin(900);
  }

  button(t, id, label, { primary = false, enabled = true, icon = null, onClick }) {
    return h_flex().id(id).h(30).px(12).gap(6).items_center().justify_center().rounded(7).flex_none()
      .when(primary && enabled, (el) => el.bg(t.solid).text_color(t.solid_foreground))
      .when(!primary || !enabled, (el) => el.border_1().border_color(t.border).text_color(enabled ? t.foreground : t.dim))
      .when(enabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)).on_click((_e, cx) => { onClick(cx); cx.notify(); }))
      .when(Boolean(icon), (el) => el.child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)))
      .child(label);
  }

  header(t) {
    const pill = (s, i) => {
      const on = i === this.sourceAt;
      return div().id(`ab-src-${s.id}`).h(26).px(10).flex().items_center().rounded(6).flex_none().cursor_pointer()
        .text_size(12.5).text_color(on ? t.foreground : t.muted)
        .when(on, (el) => el.bg(t.selected))
        .hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => { if (i !== this.sourceAt) this.selectSource(i, cx); else this.back(); cx.notify(); })
        .child(s.name);
    };
    return h_flex().h(46).flex_none().px(PAD).gap(4).items_center().border_b_1().border_color(t.border).bg(t.chrome)
      .child(div().flex_none().mr(10).text_size(14).font_semibold().child("Audiobooks"))
      .child(h_flex().flex_1().min_w(0).gap(2).items_center().overflow_hidden().children(this.sources.map(pill)))
      .when(this.loading || Boolean(this.detail?.loading), (el) => el.child(this.spinner(t)))
      .child(h_flex().w(300).flex_none().h(30).px(8).gap(6).items_center().rounded(7).border_1()
        .border_color(this.searchFocused ? t.accent : t.border).bg(t.background)
        .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none().text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(12.5).text_color(t.foreground)));
  }

  message(t, text, { color = null, spin = false, retry = false } = {}) {
    return v_flex().flex_1().min_h(0).items_center().justify_center().gap(12).p(PAD)
      .child(h_flex().gap(8).items_center()
        .when(spin, (el) => el.child(this.spinner(t, 15)))
        .child(div().text_color(color ?? t.muted).child(text)))
      .when(retry, (el) => el.child(this.button(t, "ab-retry", "Retry  (r)", { onClick: (cx) => this.reload(cx) })));
  }

  gridView(t) {
    const source = this.source();
    if (this.down) return this.message(t, DOWN_MESSAGE, { color: t.blocked, retry: true });
    if (this.error) return this.message(t, `Couldn't load books: ${this.error}`, { color: t.blocked, retry: true });
    if (this.loading && !this.books.length) return this.message(t, source ? `Loading ${source.name}…` : "Connecting to audiobook-browser…", { spin: true });
    if (!this.books.length) {
      const text = this.query ? `No books match “${this.query}” in ${source?.name ?? "this source"}.`
        : this.page > 1 ? "No more books here." : "Nothing here.";
      return this.message(t, text);
    }
    const rows = [];
    for (let i = 0; i < this.books.length; i += this.cols) rows.push(this.books.slice(i, i + this.cols));
    return v_flex().id("ab-grid").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).p(PAD).gap(GAP)
      .when(this.loading, (el) => el.opacity(0.55))
      .children(rows.map((row, r) => h_flex().id(`ab-row-${r}`).gap(GAP).items_start().flex_none()
        .children(row.map((b, c) => this.card(t, b, r * this.cols + c)))));
  }

  cover(t, b, size) {
    const file = b?.cover_url ? coverName(b.cover_url) : null;
    const initial = (b?.title || "?").trim().charAt(0).toUpperCase();
    return div().w(size).h(size).flex_none().rounded(6).overflow_hidden().bg(t.surface).flex().items_center().justify_center()
      .child(file && this.covers.has(file)
        ? image(`${COVER_DIR}/${file}`).size_full()
        : div().text_size(Math.round(size / 3)).font_semibold().text_color(t.dim).child(initial));
  }

  card(t, b, i) {
    const on = i === this.at;
    const meta = [b.runtime, b.extra].filter(Boolean).join(" · ");
    return v_flex().id(`ab-book-${b.source}-${b.id}`).w(CARD).flex_none().p(CARD_PAD).gap(4).rounded(8).cursor_pointer()
      .border_1().border_color(on ? t.accent : CLEAR)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.at = i; this.openBook(b, cx); cx.notify(); })
      .child(this.cover(t, b, CARD - 2 * CARD_PAD - 2))
      .child(div().mt(2).h(36).overflow_hidden().text_size(12.5).font_semibold().child(b.title))
      .child(div().truncate().text_size(11.5).text_color(t.muted).child(b.authors?.join(", ") || "Unknown author"))
      .child(div().truncate().text_size(11).text_color(t.dim).child(meta || " "));
  }

  detailView(t) {
    const d = this.detail;
    const b = d.book ?? d.summary;
    const job = this.jobFor(b);
    const active = ACTIVE.has(job?.status);
    const inLibrary = Boolean(d.book?.in_library);
    let action;
    if (active) {
      action = this.button(t, "ab-add", job.files_total ? `Adding… ${job.files_done}/${job.files_total} files` : "Adding…", { enabled: false, icon: "spinner" });
    } else if (inLibrary) {
      action = this.button(t, "ab-add", "Already in library", { enabled: false, icon: "circle-check" });
    } else {
      action = this.button(t, "ab-add", d.adding ? "Adding…" : "Add to Audiobookshelf  (a)",
        { primary: true, enabled: Boolean(d.book) && !d.adding, icon: "plus", onClick: (cx) => this.add(cx) });
    }
    const fact = (label, value) => value
      ? h_flex().gap(8).text_size(12).child(div().w(70).flex_none().text_color(t.dim).child(label)).child(div().flex_1().min_w(0).truncate().child(String(value)))
      : null;
    const narrators = d.book?.narrators ?? [];
    const narratedBy = narrators.length > 6 ? `${narrators.slice(0, 6).join(", ")} and ${narrators.length - 6} more` : narrators.join(", ");
    const facts = [
      fact("Runtime", b.runtime),
      fact("Language", b.language),
      fact("Year", d.book?.year),
      fact("License", d.book?.license),
      fact("Files", d.book ? String(d.book.files?.length ?? 0) : null),
    ].filter(Boolean);

    let description;
    if (d.loading) description = h_flex().gap(8).items_center().text_color(t.dim).child(this.spinner(t)).child("Loading details…");
    else if (d.error) description = div().text_color(t.blocked).child(`Couldn't load this book: ${d.error}`);
    else description = TextView.html(`ab-desc-${b.source}-${b.id}`, d.book.description || "<p><i>No description.</i></p>")
      .selectable(true).scrollable(true);

    return h_flex().id("ab-detail").flex_1().min_h(0).p(PAD + 4).gap(24).items_start()
      .child(v_flex().w(240).flex_none().gap(12)
        .child(this.cover(t, b, 240))
        .child(action)
        .when(Boolean(this.config?.library_path) && !inLibrary, (el) => el.child(div().text_size(11).text_color(t.dim).child(`Downloads to ${this.config.library_path}`)))
        .child(v_flex().gap(4).children(facts)))
      .child(v_flex().flex_1().min_w(0).h_full().min_h(0).gap(6)
        .child(h_flex().id("ab-back").gap(4).items_center().text_size(12).text_color(t.muted).cursor_pointer().flex_none()
          .hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.back(); cx.notify(); })
          .child(svg("mods/workspace-chrome/chevron-left.svg").size(13))
          .child(`Back to ${this.source()?.name ?? "results"}  (Esc)`))
        .child(h_flex().gap(10).items_center().flex_none()
          .child(div().min_w(0).text_size(20).font_semibold().child(b.title || "…"))
          .when(inLibrary, (el) => el.child(h_flex().h(22).px(8).gap(4).items_center().rounded(11).flex_none()
            .bg(t.done).text_color(t.background).text_size(11).font_semibold()
            .child(svg("mods/workspace-chrome/circle-check.svg").size(12))
            .child("In library"))))
        .when(Boolean(b.authors?.length), (el) => el.child(div().flex_none().text_color(t.muted).child(`by ${b.authors.join(", ")}`)))
        .when(Boolean(narratedBy), (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child(`Read by ${narratedBy}`)))
        .when(Boolean(d.book?.genres?.length), (el) => el.child(h_flex().flex_none().flex_wrap().gap(6).py(2)
          .children(d.book.genres.map((g) => div().h(20).px(8).flex().items_center().rounded(10).bg(t.surface).text_size(11).text_color(t.muted).child(g)))))
        .child(v_flex().id("ab-desc").flex_1().min_h(0).mt(6).pt(8).border_t_1().border_color(t.border).child(description)));
  }

  jobsStrip(t, jobs) {
    const row = (j) => {
      const active = ACTIVE.has(j.status);
      const frac = j.files_total ? Math.min(1, j.files_done / j.files_total) : 0;
      const icon = active ? this.spinner(t, 12)
        : svg(`mods/workspace-chrome/${j.status === "failed" ? "x" : "circle-check"}.svg`).size(12).flex_none()
          .text_color(j.status === "failed" ? t.blocked : j.status === "done" ? t.done : t.dim);
      const state = j.status === "queued" ? "Queued"
        : j.status === "running" ? `${j.files_done}/${j.files_total || "?"} files`
        : j.status === "done" ? "Added to Audiobookshelf"
        : j.status === "exists" ? "Already in library"
        : `Failed: ${j.error ?? "unknown error"}`;
      return h_flex().id(`ab-job-${j.id}`).h(22).gap(10).items_center().text_size(12)
        .child(icon)
        .child(div().flex_1().min_w(0).truncate().child(j.title))
        .when(j.status === "running", (el) => el.child(div().w(140).h(4).flex_none().rounded(2).bg(t.border)
          .child(div().h_full().rounded(2).bg(t.accent).w(Math.round(140 * frac)))))
        .child(div().flex_none().max_w(320).truncate().text_color(j.status === "failed" ? t.blocked : t.dim).child(state));
    };
    return v_flex().flex_none().px(PAD).py(6).gap(2).border_t_1().border_color(t.border).bg(t.chrome).children(jobs.map(row));
  }

  footer(t) {
    const source = this.source();
    const navButton = (id, icon, enabled, by) =>
      div().id(id).size(20).flex_none().rounded(5).flex().items_center().justify_center()
        .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.turnPage(by, cx); cx.notify(); }))
        .child(svg(`mods/workspace-chrome/${icon}.svg`).size(12).text_color(enabled ? t.foreground : t.dim));
    const where = source
      ? [source.name, this.query ? `“${this.query}”` : "browse", `page ${this.page}`, this.books.length ? `${this.books.length} books` : null].filter(Boolean).join(" · ")
      : "";
    const hints = this.detail
      ? "a add · Esc back · / search · Tab source"
      : "←↓↑→ hjkl move · Enter open · / search · Tab or [ ] source · n/p page · r reload · Esc close";
    return h_flex().h(28).flex_none().px(PAD - 6).gap(4).items_center().text_size(11).text_color(t.dim).border_t_1().border_color(t.border).bg(t.chrome)
      .when(!this.detail, (el) => el
        .child(navButton("ab-prev", "chevron-left", !this.loading && this.page > 1, -1))
        .child(navButton("ab-next", "chevron-right", !this.loading && this.books.length > 0, 1)))
      .child(div().flex_1().min_w(0).truncate().ml(4).child(where))
      .child(div().flex_none().child(hints));
  }
}
