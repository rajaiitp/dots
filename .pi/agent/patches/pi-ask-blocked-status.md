Local patch: make pi report "blocked" (OSC 7501, kind "question") while an ask_user question is open,
so Herdr/tuios show "needs you" (▲) instead of "working" (●). pi reports blocked only for dialogs
that pass `blocked` to ctx.ui.custom(); pi-ask doesn't.
File: npm/node_modules/@eko24ive/pi-ask/src/ui/controller.ts, the ctx.ui.custom<AskResult>(...) call in the ask flow.
Add a second argument to that call:

  { blocked: { kind: "question", message: "Waiting for your answer" } }

Re-apply after `pi update` / reinstall of @eko24ive/pi-ask. Takes effect in pi sessions started afterwards.
