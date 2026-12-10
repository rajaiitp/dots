// Ctrl-click a web link in any terminal: open it in the Browser tab (qutebrowser,
// the full browser), as a new qutebrowser tab. The Browser tab is reused, or made.
// Remote terminals' links pass on to the next handler (the system opener).

import { exec, home } from "herdr";

export async function handleLink({ link, source }) {
  if (link.kind !== "url" || source?.machine) return "pass";
  await exec(`${home()}/.local/bin/herdr-browser`, ["open", link.url], { timeout: 20000 });
  return "handled";
}
