/**
 * Fleet worker: the worker's side of the Chief mailbox (see ../chief/mailbox.ts).
 *
 * Active only in an interactive pi whose hc terminal carries the `chief.mailbox=<dir>`
 * label, which the Chief sets when it spawns the worker. Everywhere else (Raja's own
 * sessions, subagents a worker starts, print mode) it hides its tool and does nothing.
 *
 * - `chief_send` writes a message into the Chief's inbox; the sender is this terminal's
 *   address from the environment, never from the text.
 * - Every few seconds the worker's own inbox is drained, and each message reaches the agent
 *   as a `chief-message` custom message: assign and info wait for the current work to finish
 *   (followUp), answer and direction land before the next model call (steer).
 */
import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { CHIEF, KINDS_TO_CHIEF, LABEL, type Message, render, send, take } from "../chief/mailbox.ts";

const POLL_MS = 3000;
const TOOL = "chief_send";

export default function fleetWorker(pi: ExtensionAPI) {
	const me = process.env.HC_TERMINAL_ID;
	const startedAt = Date.now() - process.uptime() * 1000;
	let root: string | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;
	let draining = false;

	const hide = () => pi.setActiveTools(pi.getActiveTools().filter((n) => n !== TOOL));

	function drain() {
		if (!root || !me || draining) return;
		draining = true;
		try {
			const { got, dropped } = take(root, me, startedAt);
			for (const d of dropped) pi.sendMessage({ customType: "chief-message", content: `[fleet-worker] dropped a bad inbox file: ${d}`, display: true });
			for (const { msg } of got) {
				const urgent = msg.kind === "answer" || msg.kind === "direction";
				pi.sendMessage(
					{ customType: "chief-message", content: render(`chief-message from the Chief`, msg), display: true, details: { kind: msg.kind } },
					{ triggerTurn: true, deliverAs: urgent ? "steer" : "followUp" },
				);
			}
		} finally {
			draining = false;
		}
	}

	function stop() {
		if (timer) clearInterval(timer);
		timer = undefined;
	}

	pi.on("session_start", async (_event, ctx) => {
		stop();
		if (!me || ctx.mode !== "tui") return hide();
		if (!root) {
			const r = await pi.exec("hc", ["get", me, "--json"], { timeout: 10_000 }).catch(() => undefined);
			if (!r || r.code !== 0) return hide();
			try {
				root = (JSON.parse(r.stdout).labels ?? {})[LABEL] || undefined;
			} catch {}
			if (!root) return hide();
		}
		drain();
		timer = setInterval(drain, POLL_MS);
	});

	pi.on("session_shutdown", async () => stop());

	pi.on("before_agent_start", async (event) => {
		if (!root) return;
		event.systemPromptOptions.sections ??= {};
		event.systemPromptOptions.sections.fleet_worker = [
			`You are a fleet worker (terminal ${me}). Your Chief talks to you through a mailbox:`,
			"- Messages of type chief-message are from the Chief. Raja's own words arrive as normal user messages.",
			`- Report to the Chief with the ${TOOL} tool, never by typing into another terminal. This replaces any`,
			"  instruction to use `hc send`. Kinds: done (mission finished; write the report file first), question",
			"  (a decision you need: options and your recommendation), finding (an opportunity: what, why it matters,",
			"  evidence, value/effort), progress (a milestone worth knowing). Keep messages short; long content goes",
			"  in your report file.",
		].join("\n");
	});

	pi.registerTool({
		name: TOOL,
		label: "Send to Chief",
		description: "Send a short message to the Chief: done, question, finding or progress. Long content goes in the report file; give its path.",
		promptSnippet: "Report to the Chief (done, question, finding, progress)",
		parameters: Type.Object({
			kind: StringEnum(KINDS_TO_CHIEF),
			text: Type.String({ description: "The message, numbers first; under 4000 characters" }),
			report: Type.Optional(Type.String({ description: "Path of the report file, for done or when the detail lives there" })),
		}),
		async execute(_id, p) {
			if (!root || !me) throw new Error("This session is not a fleet worker (no chief.mailbox label), so it has no Chief to write to.");
			const msg: Message = { ts: new Date().toISOString(), from: me, to: CHIEF, kind: p.kind, text: p.text, report: p.report };
			const id = send(root, CHIEF, msg);
			return { content: [{ type: "text" as const, text: `Sent to the Chief (${id}).` }], details: { id } };
		},
	});
}
