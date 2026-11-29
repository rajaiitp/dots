// Starts plannotator-tui's herdr-core launcher (`plannotator-tui hc ...`). The launcher
// opens the review in a terminal of its own; Send in the review goes to the agent in
// `terminal` with `hc send` (a plain shell copies instead).
// With `tab`, the review opens as a new tab of that name (bin/annotate-tab); without, it
// shows over the current tab. Local terminals only: plannotator-tui's hc mode doesn't reach
// other machines yet.

import { exec, notify, appHome } from "herdr";

export async function annotate(args, terminal, cwd, tab = null) {
  if (!terminal || terminal.includes("/")) {
    notify({ title: "Annotate", body: "Needs a terminal on this computer.", level: "warning" });
    return false;
  }
  const [cmd, argv] = tab
    ? [`${appHome()}/mods/annotate/bin/annotate-tab`, [tab, ...args, "--terminal", terminal]]
    : ["plannotator-tui", ["hc", ...args, "--terminal", terminal]];
  try {
    const r = await exec(cmd, argv, { cwd: cwd ?? undefined, timeout: 30000 });
    if (r.code === 0) return true;
    const why = (r.stderr || r.stdout).trim().split("\n").filter(Boolean).slice(-3).join("\n");
    notify({ title: "Annotate failed", body: why || `exit ${r.code}`, level: "error" });
  } catch (e) {
    notify({ title: "Annotate failed", body: `couldn't start ${cmd}: ${e?.message ?? e}`, level: "error" });
  }
  return false;
}

// The tab name for a markdown file or folder: its last path part.
export const tabName = (path) => (path ?? "").replace(/\/+$/, "").split("/").pop() || "review";
