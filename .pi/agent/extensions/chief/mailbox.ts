/**
 * The fleet mailbox: how the Chief and its workers exchange messages without typing into
 * each other's terminals.
 *
 *   <project>/state/mailbox/
 *     chief/                      the Chief's inbox (fixed name, so a takeover strands nothing)
 *     <addr>/                     a worker's inbox, by hc address (t15)
 *       <ms>-<seq>-<from>.json    one message; written as .tmp in the same dir, then renamed
 *       read/                     consumed messages, moved here (the audit trail)
 *
 * No locks and no daemon: rename is atomic, and a reader lists, parses and moves. Polling is
 * the delivery mechanism; nothing watches. A message's id is its file name.
 */
import * as fs from "node:fs";
import * as path from "node:path";

export const KINDS_TO_WORKER = ["assign", "answer", "direction", "info"] as const;
export const KINDS_TO_CHIEF = ["done", "question", "finding", "progress"] as const;
export type Kind = (typeof KINDS_TO_WORKER)[number] | (typeof KINDS_TO_CHIEF)[number];

export type Message = {
	ts: string; // ISO time of writing
	from: string; // hc address of the sender (t15), or "chief"
	to: string; // inbox name: "chief" or an hc address
	kind: Kind;
	text: string;
	report?: string; // path of a report file, when there is one
};

export type Received = { id: string; msg: Message };

/** The Chief's inbox name. */
export const CHIEF = "chief";
/** The hc label that tells a worker where its fleet's mailbox is. */
export const LABEL = "chief.mailbox";
export const TEXT_LIMIT = 4000;

const safe = (s: string) => s.replace(/[^A-Za-z0-9_.-]/g, "_");
let seq = 0;

export function inboxDir(root: string, inbox: string): string {
	return path.join(root, safe(inbox));
}

/** Append MSG to INBOX under ROOT. Returns the message id. */
export function send(root: string, inbox: string, msg: Message): string {
	const dir = inboxDir(root, inbox);
	fs.mkdirSync(dir, { recursive: true });
	if (msg.text.length > TEXT_LIMIT) msg = { ...msg, text: `${msg.text.slice(0, TEXT_LIMIT)}\n[cut at ${TEXT_LIMIT} characters]` };
	const id = `${String(Date.now()).padStart(13, "0")}-${String(++seq % 10_000).padStart(4, "0")}-${safe(msg.from)}.json`;
	const tmp = path.join(dir, `.${id}.tmp`);
	fs.writeFileSync(tmp, JSON.stringify(msg));
	fs.renameSync(tmp, path.join(dir, id)); // same directory: never crosses a mount or subvolume
	return id;
}

/**
 * Take every unread message from INBOX, oldest first, moving each to read/. A file whose
 * `from` does not match its name, or whose JSON is broken, is moved aside and reported in
 * `dropped`. Messages written before NOT_BEFORE (ms) are dropped too: they were for an
 * earlier occupant of a reused address.
 */
export function take(root: string, inbox: string, notBefore = 0): { got: Received[]; dropped: string[] } {
	const dir = inboxDir(root, inbox);
	const got: Received[] = [];
	const dropped: string[] = [];
	let names: string[];
	try {
		names = fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort();
	} catch {
		return { got, dropped };
	}
	if (names.length === 0) return { got, dropped };
	const read = path.join(dir, "read");
	fs.mkdirSync(read, { recursive: true });
	for (const id of names) {
		const file = path.join(dir, id);
		let msg: Message | undefined;
		try {
			msg = JSON.parse(fs.readFileSync(file, "utf8")) as Message;
		} catch {}
		const fromOk = msg && typeof msg.from === "string" && id.endsWith(`-${safe(msg.from)}.json`);
		const fresh = msg && Date.parse(msg.ts) >= notBefore;
		try {
			fs.renameSync(file, path.join(read, id));
		} catch {
			continue; // another reader took it first
		}
		if (msg && fromOk && fresh && typeof msg.text === "string") got.push({ id, msg });
		else dropped.push(`${id}: ${!msg ? "unreadable" : !fromOk ? `from "${msg.from}" does not match the file name` : !fresh ? "older than this agent" : "no text"}`);
	}
	return { got, dropped };
}

/** Remove a worker's inbox entirely (a new worker got its address). */
export function clear(root: string, inbox: string): void {
	fs.rmSync(inboxDir(root, inbox), { recursive: true, force: true });
}

/** How a message is shown to the agent that receives it. The body is fenced so it can't forge a second header. */
export function render(header: string, msg: Message): string {
	const lines = [`[${header}] ${msg.kind.toUpperCase()}`, "```text", msg.text.replace(/```/g, "'''"), "```"];
	if (msg.report) lines.push(`Report file: ${msg.report}`);
	return lines.join("\n");
}
