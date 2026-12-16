// Brings mddog pages back after the Herdr window is closed and reopened.
//
// The problem: mddog (`mdd`, the Markdown viewer opened by Ctrl+Shift+M) draws the page as Kitty
// graphics images. Those live in the window's renderer, not in the text screen herdr-core keeps,
// so a reopened window shows a mddog tab with only its status bar. mddog resends its images on
// a resize (and only if the size actually changed: a bare SIGWINCH is ignored), so this mod,
// placed in the layout as a zero-pixel block (a hidden block's mod never runs), makes every
// live mddog terminal one column narrower and then wide again, a couple of seconds after the
// window starts. Nothing is typed into the program and the page keeps its place.
//
// Remove: delete the "mdd-redraw" block (last child of "work") from layouts/raja.json and this
// folder. Write mod.json before main.js when making a mod: the app watches mods/ and places a
// mod without one as a 320 px block at the layout root.

import { View, div } from "gpui-kit";
import { hc, exec, checking } from "herdr";

const START_DELAY_MS = 2500; // let the window attach its terminal views first
const BACK_DELAY_MS = 500;   // longer than mddog's 120 ms resize debounce, so both sizes count

async function liveTerminals() {
  const r = await hc(["ls", "--json"]);
  if (r.code !== 0) return [];
  return (JSON.parse(r.stdout).terminals ?? []).filter((t) => t.state === "live").map((t) => t.address);
}

// The mddog process in a terminal, or null. `hc get` names the foreground program.
async function mddPid(address) {
  const r = await hc(["get", address]);
  if (r.code !== 0) return null;
  const fg = JSON.parse(r.stdout).foreground;
  return fg && fg.name === "mdd" ? fg.pid : null;
}

async function nudge(pid, cx) {
  const tty = (await exec("readlink", [`/proc/${pid}/fd/0`])).stdout.trim();
  if (!tty.startsWith("/dev/pts/")) return false;
  const size = (await exec("stty", ["-F", tty, "size"])).stdout.trim().split(/\s+/);
  const cols = Number(size[1]);
  if (!(cols > 1)) return false;
  await exec("stty", ["-F", tty, "cols", String(cols - 1)]);
  await cx.sleep(BACK_DELAY_MS);
  await exec("stty", ["-F", tty, "cols", String(cols)]);
  return true;
}

export async function redrawAll(cx) {
  let n = 0;
  for (const address of await liveTerminals()) {
    const pid = await mddPid(address);
    if (pid && (await nudge(pid, cx))) n++;
  }
  return n;
}

export default class MddRedraw extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.timer.after(START_DELAY_MS, (cx) => { cx.spawn((cx) => redrawAll(cx)); });
  }

  render() {
    return div().size(0);
  }
}
