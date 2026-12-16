/**
 * herdr-resume: let Herdr bring this Pi session back after a reboot.
 *
 * Herdr keeps a terminal through a reboot but replaces its program with a
 * shell. Terminal labels survive, so this stores how to resume the session in
 * the terminal's `resume` label. ~/.config/herdr-resume/herdr-resume types it
 * into the shell as soon as the desktop session (and with it Herdr's core)
 * starts again.
 *
 * Quitting Pi normally clears the label. Being killed by a signal (reboot,
 * logout, kill) leaves it, so the session comes back.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { existsSync } from "node:fs";

const terminal = process.env.HC_TERMINAL_ID;

// Per process, so it survives /reload, /new and /resume.
const state: { label?: string; signalled: boolean; listening: boolean } =
	((globalThis as any).__herdrResume ??= { signalled: false, listening: false });

const quote = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;

// Pi writes the session file after the first message; until then there is
// nothing to resume, so a fresh `pi` is the best restore.
function resumeCommand(ctx: ExtensionContext): string {
	const file = ctx.sessionManager.getSessionFile();
	return file && existsSync(file) ? `pi --session ${quote(file)}` : "pi";
}

export default function (pi: ExtensionAPI) {
	if (!terminal) return; // not running in a Herdr terminal

	async function setLabel(value: string) {
		if (state.label === value) return;
		// `resume=` with no value removes the label.
		const result = await pi.exec("hc", ["label", terminal!, `resume=${value}`], { timeout: 3000 });
		if (result.code === 0) state.label = value;
	}

	pi.on("session_start", async (_event, ctx) => {
		// Print/JSON/RPC Pi processes (subagents) inherit this terminal's id.
		if (ctx.mode !== "tui") return;
		if (!state.listening) {
			state.listening = true;
			// Pi's own handlers shut it down; this only records why it is exiting.
			process.on("SIGTERM", () => (state.signalled = true));
			process.on("SIGHUP", () => (state.signalled = true));
		}
		await setLabel(resumeCommand(ctx));
	});

	// Switch from `pi` to `pi --session …` once the session file exists.
	pi.on("agent_end", async (_event, ctx) => {
		if (ctx.mode === "tui") await setLabel(resumeCommand(ctx));
	});

	pi.on("session_shutdown", async (event, ctx) => {
		if (ctx.mode !== "tui" || event.reason !== "quit" || state.signalled) return;
		await setLabel("");
	});
}
