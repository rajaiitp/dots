// Web: a reader-mode browser in a Herdr tab. Ctrl+Shift+U (keys.json: tab.new {mod: "web"}),
// or Ctrl-click a URL in a terminal (link.js, which reuses an open web tab).
//
// bin/web-fetch gets the page and turns its main content into Markdown (pandoc);
// Herdr draws that natively. No JavaScript runs, so a page that is only a JS
// shell says so and offers the full browser: qutebrowser in the Browser tab (web-open).
//
// Keys: Ctrl+L edit the address · Enter go · Alt+←/→ back/forward · Ctrl+R reload
//       Ctrl+B open in qutebrowser · Esc close the tab. Links in the page are clickable.
// Bookmarks: ~/.config/herdr-app/web-bookmarks.json ({ name, url, browser?: true }).

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextView } from "gpui-base";
import { theme, props, closeOverlay, exec, notify, home, appHome, readTextFile, run, panes, shared } from "herdr";

const DEFAULT_BOOKMARKS = [
  { name: "Audiobooks", url: "http://localhost:13380", browser: true },
  { name: "Arch wiki", url: "https://wiki.archlinux.org" },
];
const STATE_DIR = `${home()}/.local/state/herdr-web`;

export default class Web extends View {
  init(_props, cx) {
    this.history = [];
    this.at = -1;
    this.page = null;      // { url, title, markdown, words, type, needs_js, error }
    this.loading = null;   // url being fetched
    this.bookmarks = DEFAULT_BOOKMARKS;
    this.pageId = 0;
    this.handle = cx.focus_handle();
    this.seen = shared("web.open")?.nonce ?? null; // link.js requests, see render()
    this.input = InputState.new({ placeholder: "Address or search…" });
    this.input.on("submit", (_e, cx) => this.go(this.input.value(), cx));

    const start = props()?.url;
    cx.spawn(async (cx) => {
      await this.loadBookmarks();
      if (start) {
        await this.open(start, cx);
      } else {
        const last = await this.readState();
        if (last?.url) await this.open(last.url, cx);
        else this.input.focus();
      }
      cx.notify();
    });
  }

  async loadBookmarks() {
    try {
      const text = await readTextFile(`${appHome()}/web-bookmarks.json`);
      const list = text ? JSON.parse(text) : null;
      if (Array.isArray(list) && list.length) this.bookmarks = list;
    } catch {
      // keep the defaults
    }
  }

  async readState() {
    try {
      const text = await readTextFile(`${STATE_DIR}/last.json`);
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  }

  saveState() {
    const text = JSON.stringify({ url: this.page?.url ?? null });
    exec("sh", ["-c", 'mkdir -p "$1" && printf "%s" "$2" > "$1/last.json"', "sh", STATE_DIR, text], { timeout: 5000 }).catch(() => {});
  }

  // What the address bar holds: a URL, a host, or words to search for.
  normalize(text) {
    const s = text.trim();
    if (!s) return null;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return s;
    if (/^(localhost|[\w.-]+\.[a-z]{2,}|\d+\.\d+\.\d+\.\d+)(:\d+)?(\/|$)/i.test(s)) return `https://${s}`;
    return `https://html.duckduckgo.com/html/?q=${encodeURIComponent(s)}`;
  }

  go(text, cx) {
    const url = this.normalize(text);
    if (!url) return;
    cx.spawn(async (cx) => { await this.open(url, cx); cx.notify(); });
  }

  async open(url, cx, { push = true } = {}) {
    if (push) {
      this.history = this.history.slice(0, this.at + 1);
      this.history.push(url);
      this.at = this.history.length - 1;
    }
    this.loading = url;
    this.input.set_value(url);
    this.handle.focus();
    cx.notify();
    let page;
    try {
      const r = await exec(`${appHome()}/mods/web/bin/web-fetch`, [url], { timeout: 70000 });
      page = JSON.parse(r.stdout);
    } catch (e) {
      page = { url, error: String(e?.message ?? e) };
    }
    if (this.loading !== url) return; // a newer navigation won
    this.loading = null;
    this.page = page;
    this.pageId++;
    cx.notify(); // redraw now, not only when the caller gets round to it
    if (page.url && page.url !== url) {
      this.history[this.at] = page.url;
      this.input.set_value(page.url);
    }
    this.saveState();
  }

  back(cx) {
    if (this.at <= 0) return;
    this.at--;
    cx.spawn(async (cx) => { await this.open(this.history[this.at], cx, { push: false }); cx.notify(); });
  }

  forward(cx) {
    if (this.at >= this.history.length - 1) return;
    this.at++;
    cx.spawn(async (cx) => { await this.open(this.history[this.at], cx, { push: false }); cx.notify(); });
  }

  reload(cx) {
    if (this.at < 0) return;
    cx.spawn(async (cx) => { await this.open(this.history[this.at], cx, { push: false }); cx.notify(); });
  }

  // Hand the page to the full browser (qutebrowser in the Browser tab) and get out of its way.
  browser(url) {
    const target = url ?? this.page?.url ?? this.normalize(this.input.value());
    if (!target) return;
    const open = `${home()}/.config/qutebrowser/web-open`;
    exec("sh", ["-c", 'setsid -f "$0" "$1" </dev/null >/dev/null 2>&1', open, target], { timeout: 5000 })
      .catch((e) => notify({ title: "Web", body: `web-open failed: ${e?.message ?? e}`, level: "error" }));
    this.close();
  }

  // In an overlay: close it. In a tab (the usual case): close the tab.
  close() {
    const p = props();
    if (p?.overlay) return closeOverlay(p.overlay);
    const mine = panes().find((x) => x.pane === p?.pane) ?? panes().find((x) => x.mod === "web");
    if (mine) run("tab.close", { id: mine.tab, confirmed: true });
  }

  render(cx) {
    const t = theme();
    // A Ctrl-clicked link while this tab is open (link.js sets web.open).
    const req = shared("web.open");
    if (req?.nonce && req.nonce !== this.seen) {
      this.seen = req.nonce;
      this.go(req.url, cx);
    }
    const page = this.page;
    const title = this.loading ? `Loading ${this.loading}…` : page?.title || page?.url || "Web";

    const iconButton = (id, icon, tip, enabled, onClick) =>
      div().id(id).size(26).flex_none().rounded(6).flex().items_center().justify_center()
        .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => onClick(cx)))
        .child(svg(`mods/workspace-chrome/${icon}.svg`).size(14).text_color(enabled ? t.foreground : t.dim));

    const chip = (b) =>
      h_flex().id(`bm-${b.url}`).h(22).px(8).gap(5).items_center().rounded(6).flex_none().cursor_pointer()
        .text_size(11.5).text_color(t.muted)
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => (b.browser ? this.browser(b.url) : this.go(b.url, cx)))
        .when(Boolean(b.browser), (el) => el.child(svg("mods/workspace-chrome/monitor.svg").size(11).text_color(t.dim)))
        .child(b.name);

    let body;
    if (this.loading && !page) {
      body = div().p(16).text_color(t.dim).child("Loading…");
    } else if (page?.error) {
      body = v_flex().p(16).gap(8)
        .child(div().text_color(t.blocked).child(`Couldn't load this page: ${page.error}`))
        .child(div().text_size(11.5).text_color(t.dim).child(page.url ?? ""));
    } else if (page?.needs_js) {
      body = v_flex().p(16).gap(10).items_start()
        .child(div().font_semibold().text_color(t.foreground).child(page.title || page.url))
        .child(div().text_color(t.muted).child("This page is a JavaScript app: the server only sends an empty shell, so there is nothing to read here."))
        .child(h_flex().id("needs-js-open").h(30).px(12).items_center().gap(6).rounded(7).flex_none()
          .bg(t.solid).text_color(t.solid_foreground).cursor_pointer()
          .on_click(() => this.browser())
          .child(svg("mods/workspace-chrome/monitor.svg").size(13))
          .child("Open in browser  (Ctrl+B)"));
    } else if (page) {
      body = TextView.markdown(`web-page-${this.pageId}`, page.markdown || "*Nothing to show.*")
        .selectable(true).scrollable(true)
        .on_link_click((url, cx) => { if (/^https?:\/\//i.test(url)) this.go(url, cx); });
    } else {
      body = div().p(16).text_color(t.dim).child("Type an address or search, pick a bookmark, or Ctrl-click a link in a terminal.");
    }

    const meta = page && !this.loading
      ? [page.type, page.words ? `${page.words} words` : null, page.scripts ? `${page.scripts} scripts dropped` : null].filter(Boolean).join(" · ")
      : "";

    return v_flex().id("web").track_focus(this.handle).size_full().min_h(0).bg(t.popover).text_size(13).text_color(t.foreground)
      .on_key_down((e, cx) => {
        const k = e.key, ctrl = e.modifiers.control, alt = e.modifiers.alt;
        if (k === "escape") this.close();
        else if (ctrl && k === "l") { this.input.focus(); this.input.set_selected_range?.({ start: 0, end: this.input.value().length }); }
        else if (ctrl && k === "r") this.reload(cx);
        else if (ctrl && k === "b") this.browser();
        else if (alt && k === "left") this.back(cx);
        else if (alt && k === "right") this.forward(cx);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      // Address bar
      .child(h_flex().h(40).flex_none().px(8).gap(4).items_center().border_b_1().border_color(t.border)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(iconButton("web-back", "chevron-left", "Back", this.at > 0, (cx) => this.back(cx)))
        .child(iconButton("web-fwd", "chevron-right", "Forward", this.at < this.history.length - 1, (cx) => this.forward(cx)))
        .child(iconButton("web-reload", "spinner", "Reload", this.at >= 0, (cx) => this.reload(cx)))
        .child(h_flex().flex_1().h(28).px(8).gap(6).items_center().rounded(7).border_1().border_color(t.border).bg(t.input)
          .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none().text_color(t.dim))
          .child(Input.new(this.input).flex_1().h_full().text_size(12.5).text_color(t.foreground)))
        .child(iconButton("web-browser", "monitor", "Open in browser", true, () => this.browser()))
        .child(iconButton("web-close", "x", "Close", true, () => this.close())))
      // Bookmarks
      .child(h_flex().h(30).flex_none().px(8).gap(2).items_center().overflow_hidden().border_b_1().border_color(t.border)
        .children(this.bookmarks.map(chip)))
      // Page
      .child(v_flex().id("web-body").flex_1().min_h(0).overflow_hidden().px(14).py(6).child(body))
      // Status
      .child(h_flex().h(24).flex_none().px(10).gap(12).items_center().text_size(11).text_color(t.dim).border_t_1().border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().child(title))
        .child(div().flex_none().child(meta))
        .child(div().flex_none().child("Ctrl+L address · Alt+←/→ · Ctrl+B browser · Esc")));
  }
}
