// Ctrl-click a .md path in a terminal: open it in plannotator-tui for review, in a new tab
// named after the file. Send goes back to the agent in the terminal that was clicked. Remote terminals fall through to
// the next handler / Herdr's opener.

import { annotate, tabName } from "./run.js";

export async function handleLink({ link, source }) {
  if (link.kind !== "file" || !link.path || source.machine) return "pass";
  await annotate(["open", link.path], source.terminal, source.cwd, tabName(link.path));
  return "handled";
}
