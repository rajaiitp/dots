// Ctrl-click a URL in any terminal: read it in the web tab (reader mode) instead
// of the system browser. An open web tab is reused and brought forward; else a
// new tab is made. Pages that need JavaScript offer the Browser tab (qutebrowser)
// from there. Remove the link_handlers entry in mod.json to go back to the
// system browser.

import { run, panes, setShared } from "herdr";

export function handleLink({ link }) {
  if (link.kind !== "url") return "pass";
  const open = panes().find((p) => p.mod === "web");
  if (open) {
    // The web mod watches this and navigates; the nonce makes repeats distinct.
    setShared("web.open", { url: link.url, nonce: Date.now() });
    run("tab.select", { id: open.tab });
  } else {
    run("tab.new", { name: "Web", mod: "web", props: { url: link.url } });
  }
  return "handled";
}
