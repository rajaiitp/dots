// A small popup (Ctrl+Shift+A, keys.json: "mod.open:annotate") for reviewing the focused
// terminal's work in plannotator-tui: the agent's last reply, its uncommitted changes, or the
// markdown in its folder. Send in the review goes back to that terminal's agent.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, props, closeOverlay, focused, spaces, panes, run } from "herdr";
import { annotate, tabName } from "./run.js";

const ACTIONS = [
  { key: "l", label: "Agent's last reply", args: ["last", "--newest"] },
  { key: "p", label: "Pick a recent reply…", args: ["last"] },
  { key: "r", label: "Review uncommitted changes", args: ["review"] },
  { key: "c", label: "Pick changes to review…", args: ["review", "--pick"] },
  { key: "f", label: "Markdown in this folder", args: ["open"], tab: true },
  { key: "m", label: "Find a markdown file…  (Ctrl+Shift+M)", picker: true },
];

export default class Annotate extends View {
  init(_props, cx) {
    // Taken now: the popup has the keyboard from here on.
    const f = focused();
    const machine = spaces().find((s) => s.id === f?.space)?.machine ?? null;
    this.terminal = !machine && f?.terminal && !f.terminal.includes("/") ? f.terminal : null;
    this.cwd = f?.cwd ?? null;
    this.app = panes().find((p) => p.terminal && p.terminal === f?.terminal)?.app ?? null;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  go(action) {
    closeOverlay(props().overlay);
    if (action.picker) run("mod.open", { name: "md-picker" });
    else if (this.terminal) annotate(action.args, this.terminal, this.cwd, action.tab ? tabName(this.cwd) : null);
  }

  render() {
    const t = theme();
    const on = Boolean(this.terminal);
    const row = (a) =>
      h_flex().id(`annotate-${a.key}`).h(26).px(9).gap(10).rounded(7).items_center().flex_none()
        .text_color(on ? t.foreground : t.dim)
        .when(on, (el) => el.cursor_pointer().hover((s) => s.bg(t.selected)).on_click(() => this.go(a)))
        .child(div().w(14).text_color(t.dim).child(a.key))
        .child(div().flex_1().child(a.label));
    const who = this.terminal ? `${this.app ?? "no agent: Send copies"} · ${this.terminal}` : "no local terminal focused";
    return v_flex().id("annotate").track_focus(this.handle).size_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
        const a = ACTIONS.find((x) => x.key === e.key);
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (a && on) this.go(a);
        else return;
        cx.stop_propagation();
      })
      .child(h_flex().px(9).pt(4).pb(4).text_size(11).text_color(t.dim)
        .child(div().flex_1().child("Annotate"))
        .child(div().truncate().child(who)))
      .children(ACTIONS.map(row));
  }
}
