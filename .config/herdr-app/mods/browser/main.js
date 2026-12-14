// Browser: qutebrowser as a Herdr tab.
//
// Herdr can't hold a web engine itself, so this tab is a placeholder that
// ~/.local/bin/herdr-browser (user service herdr-browser) covers with the real
// qutebrowser window while the tab is shown, and hides it otherwise.
// The two small squares in the corners (MARK) are how the helper measures
// exactly where this tab is: keep their colour in sync with the helper.
//
// Open it with Ctrl+Shift+B, the + menu's "Browser" row, or `herdr-browser open URL`;
// all of them go to the current space's Browser tab when it has one (tabs-raja's
// openBrowserTab), so each space has at most one. Each Browser tab gets its own
// qutebrowser window (one qutebrowser, shared logins).
//
// It also hands Herdr's theme (light/dark and colours) to the helper, which
// makes qutebrowser follow it (~/.config/qutebrowser/herdr_theme.py).
//
// An "Agent browser" tab (props {agent: true}, or that tab name) is the same
// placeholder for the agents' own qutebrowser (qbctl --profile agent): the helper
// covers it with that browser's window instead, never with Raja's. qbctl opens
// one in the space of the agent that starts browsing; + menu → Agent browser,
// or `herdr-browser agent`, opens one by hand.

import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { theme, settings, panes, spaces, props, exec, home, notify, readTextFile, writeTextFile } from "herdr";

const MARK = "#fe01fd";
const AGENT_NAME = "Agent browser";  // keep in sync with herdr-browser and tabs-raja
const HELPER = `${home()}/.local/bin/herdr-browser`;
// What `herdr-browser report` writes, one file per Browser tab; written directly
// here when it exists (no process to start).
const REPORTS = `${home()}/.local/state/herdr-browser/tabs`;

export default class Browser extends View {
  init(_props, cx) {
    this.tab = null;
    this.size = null;
    this.reported = null;
    // Make sure the helper runs; it is what shows the browser here.
    exec("systemctl", ["--user", "start", "herdr-browser.service"], { timeout: 10000 }).catch(() => {});
    // Report again now and then, so the helper picks this tab up even if it was
    // restarted or missed a report. Size changes are reported at once.
    // The theme is checked then too, for changes while this tab isn't drawn.
    cx.timer.every(10000, () => { this.report(true); this.reportTheme(); });
  }

  // Herdr's theme for qutebrowser; the helper is only run when it changed.
  reportTheme() {
    const colors = theme();
    const set = settings().dark;
    // settings().dark is the appearance now; else judge by the background.
    const rgb = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(colors.background ?? "");
    const dark = typeof set === "boolean" ? set
      : rgb ? (0.299 * parseInt(rgb[1], 16) + 0.587 * parseInt(rgb[2], 16) + 0.114 * parseInt(rgb[3], 16)) < 128 : true;
    const text = JSON.stringify({ dark, colors });
    if (text === this.themeSent) return;
    this.themeSent = text;
    exec(HELPER, ["theme", text], { timeout: 20000 })
      .then((r) => r.code === 0 || notify({ title: "Browser", body: `Theme not applied: ${r.stderr || r.code}`, level: "error" }))
      .catch(() => { this.themeSent = null; });
  }

  // An Agent browser tab: opened with props {agent: true}, or named so (props may not survive a restart).
  isAgent() {
    if (props()?.agent === true) return true;
    const tab = spaces().flatMap((s) => s.tabs).find((t) => t.id === this.tab);
    return tab?.name === AGENT_NAME;
  }

  report(force = false) {
    if (!this.tab || !this.size) return;
    const kind = this.agent ? "agent" : "browser";
    const key = `${this.tab} ${Math.round(this.size.width)} ${Math.round(this.size.height)} ${kind}`;
    if (key === this.reported && !force) return;
    this.reported = key;
    const text = JSON.stringify({ tab: this.tab, w: this.size.width, h: this.size.height, kind, at: Date.now() / 1000 });
    const viaHelper = () =>
      exec(HELPER, ["report", this.tab, String(this.size.width), String(this.size.height), kind], { timeout: 5000 })
        .catch((e) => notify({ title: "Browser", body: `herdr-browser failed: ${e?.message ?? e}`, level: "error" }));
    // writeTextFile replaces the file only if it still holds what was just read.
    const file = `${REPORTS}/${this.tab}.json`;
    readTextFile(file)
      .then((current) => writeTextFile(file, text, current))
      .catch(viaHelper);
  }

  render(cx) {
    const t = theme();
    this.reportTheme();
    const me = panes().find((p) => p.mod === "browser" && p.focused) ?? panes().find((p) => p.mod === "browser");
    if (me && me.tab !== this.tab) {
      this.tab = me.tab;
      this.report();
    }
    const agent = this.isAgent();
    if (agent !== this.agent) {
      this.agent = agent;
      this.report();
    }
    // The browser normally covers this tab within a few frames; only say
    // "Opening…" if it still hasn't after 2 s, so switching here never flashes text.
    const shown = spaces().find((s) => s.active)?.tabs.find((tab) => tab.active)?.id === this.tab;
    if (shown && !this.wasShown) {
      this.hint = false;
      this.hintTimer?.cancel();
      this.hintTimer = cx.timer.after(2000, (cx) => { this.hint = true; cx.notify(); });
    }
    this.wasShown = shown;
    return v_flex().id("browser-root").size_full().relative().bg(t.background).items_center().justify_center()
      .on_size_change((size) => {
        this.size = size;
        this.report();
      })
      .child(div().absolute().top(0).left(0).w(4).h(4).bg(MARK))
      .child(div().absolute().bottom(0).right(0).w(4).h(4).bg(MARK))
      .when(this.hint && !this.agent, (el) => el
        .child(div().text_color(t.dim).text_size(12).child("Opening qutebrowser…"))
        .child(div().text_color(t.dim).text_size(11).child("If it doesn't appear: systemctl --user status herdr-browser")))
      .when(this.hint && this.agent, (el) => el
        .child(div().text_color(t.foreground).text_size(13).child("Agent browser"))
        .child(div().text_color(t.dim).text_size(12).child("The agents' own browser (qbctl --profile agent) shows here while it runs."))
        .child(div().text_color(t.dim).text_size(11).child("Not running now. Separate logins from yours.")));
  }
}
