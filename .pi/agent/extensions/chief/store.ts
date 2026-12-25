/**
 * File-backed state for the Chief: config, fleet registry, decisions, inbox,
 * opportunities, backlog. Everything lives under <root>/state so Raja can read it.
 */
import * as fs from "node:fs";
import * as path from "node:path";

export type Config = {
	maxWorkers: number;
	targetWorkers: number;
	workerTemplate: string;
	fleetLabel: string;
	wakeDebounceSeconds: number;
	idleGraceSeconds: number;
	staleWorkingMinutes: number;
	sweepMinutes: number;
	maxAutoWakesPerHour: number;
	maxSilentIdlesPerWorker: number;
	autopilot: boolean;
	desktopNotifications: boolean;
};

/**
 * Defaults for a Chief project. `fleetLabel` and `workerTemplate` are derived from the
 * project folder name when the config leaves them empty, so several Chiefs on one
 * machine each get their own fleet (hc labels) without colliding.
 */
export const DEFAULT_CONFIG: Config = {
	maxWorkers: 3,
	targetWorkers: 2,
	workerTemplate: "",
	fleetLabel: "",
	wakeDebounceSeconds: 3,
	idleGraceSeconds: 75,
	staleWorkingMinutes: 45,
	sweepMinutes: 30,
	maxAutoWakesPerHour: 30,
	maxSilentIdlesPerWorker: 2,
	autopilot: true,
	desktopNotifications: true,
};

export type WorkerRec = {
	address: string;
	name?: string;
	cwd?: string;
	domain?: string;
	model?: string;
	mission?: string;
	reportPath?: string;
	startedAt?: string;
	lastAssignedAt?: string;
	lastReportAt?: string;
	endedAt?: string;
	/** Waiting on purpose: idle checks leave it alone until it reports or is told again. */
	parked?: boolean;
};

export type Escalation = {
	id: string;
	level: "decision" | "fyi";
	title: string;
	details: string;
	options?: string[];
	recommendation?: string;
	worker?: string;
	createdAt: string;
	status: "open" | "resolved";
	answer?: string;
	resolvedAt?: string;
};

export type Opportunity = {
	id: string;
	ts: string;
	title: string;
	domain: string;
	summary: string;
	evidence?: string;
	link?: string;
	value: string;
	effort: string;
	worker?: string;
};

export type BacklogItem = {
	id: string;
	title: string;
	domain: string;
	cwd?: string;
	details?: string;
	priority: number;
	status: "open" | "taken" | "done" | "dropped";
	worker?: string;
	createdAt: string;
	updatedAt: string;
};

type Counters = { E: number; O: number; B: number };

/** Project name used for default labels: the root folder's basename, lowercased, [a-z0-9-_]. */
export function projectSlug(root: string): string {
	return (path.basename(root).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "chief").slice(0, 32);
}

export function defaultFleetLabel(root: string): string {
	return `chief.fleet=${projectSlug(root)}`;
}

export function defaultWorkerTemplate(root: string): string {
	return `${projectSlug(root)}-worker`;
}

export function findRoot(start: string): string | undefined {
	let dir = path.resolve(start);
	for (;;) {
		if (fs.existsSync(path.join(dir, "chief.config.json"))) return dir;
		const parent = path.dirname(dir);
		if (parent === dir) return undefined;
		dir = parent;
	}
}

export function expandHome(p: string): string {
	if (p === "~") return process.env.HOME ?? p;
	if (p.startsWith("~/")) return path.join(process.env.HOME ?? "", p.slice(2));
	return p;
}

const now = () => new Date().toISOString();

export class Store {
	readonly stateDir: string;
	readonly reportsDir: string;

	constructor(readonly root: string) {
		this.stateDir = path.join(root, "state");
		this.reportsDir = path.join(this.stateDir, "reports");
		fs.mkdirSync(this.reportsDir, { recursive: true });
	}

	// ---------- generic helpers ----------

	readRootText(rel: string): string {
		try {
			return fs.readFileSync(path.join(this.root, rel), "utf8");
		} catch {
			return "";
		}
	}

	private file(name: string) {
		return path.join(this.stateDir, name);
	}

	readJson<T>(name: string, fallback: T): T {
		try {
			return JSON.parse(fs.readFileSync(this.file(name), "utf8")) as T;
		} catch {
			return fallback;
		}
	}

	writeJson(name: string, data: unknown) {
		const target = this.file(name);
		const tmp = `${target}.${process.pid}.tmp`;
		fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
		fs.renameSync(tmp, target);
	}

	appendJsonl(name: string, obj: unknown) {
		fs.appendFileSync(this.file(name), `${JSON.stringify(obj)}\n`);
	}

	readJsonl<T>(name: string): T[] {
		try {
			return fs
				.readFileSync(this.file(name), "utf8")
				.split("\n")
				.filter(Boolean)
				.map((l) => JSON.parse(l) as T);
		} catch {
			return [];
		}
	}

	private nextId(kind: keyof Counters): string {
		const c = this.readJson<Counters>("counters.json", { E: 0, O: 0, B: 0 });
		c[kind] = (c[kind] ?? 0) + 1;
		this.writeJson("counters.json", c);
		return `${kind}${c[kind]}`;
	}

	// ---------- config & runtime ----------

	config(): Config {
		let raw: Partial<Config> = {};
		try {
			raw = JSON.parse(this.readRootText("chief.config.json") || "{}");
		} catch {}
		const c: Config = { ...DEFAULT_CONFIG, ...raw };
		if (!c.fleetLabel) c.fleetLabel = defaultFleetLabel(this.root);
		if (!c.workerTemplate) c.workerTemplate = defaultWorkerTemplate(this.root);
		if (!/^[^=\s]+=[^=\s]+$/.test(c.fleetLabel)) throw new Error(`chief.config.json: fleetLabel must look like key=value, got "${c.fleetLabel}"`);
		return c;
	}

	runtime(): { autopilot?: boolean; chief?: string } {
		return this.readJson("runtime.json", {});
	}

	setRuntime(patch: { autopilot?: boolean; chief?: string }) {
		this.writeJson("runtime.json", { ...this.runtime(), ...patch });
	}

	missionsActive(): boolean {
		return /^status:\s*active\b/im.test(this.readRootText("missions.md"));
	}

	// ---------- fleet registry ----------

	workers(): Record<string, WorkerRec> {
		return this.readJson("fleet.json", {} as Record<string, WorkerRec>);
	}

	upsertWorker(address: string, patch: Partial<WorkerRec>) {
		const all = this.workers();
		all[address] = { ...(all[address] ?? { address }), ...patch, address };
		this.writeJson("fleet.json", all);
	}

	// ---------- decisions & messages ----------

	logDecision(entry: { action: string; worker?: string; summary: string; rationale?: string }) {
		this.appendJsonl("decisions.jsonl", { ts: now(), ...entry });
	}

	logMessage(entry: { dir: "in" | "out"; peer: string; text: string }) {
		this.appendJsonl("messages.jsonl", { ts: now(), ...entry });
	}

	// ---------- inbox (escalations) ----------

	escalations(): Escalation[] {
		return this.readJson("inbox.json", [] as Escalation[]);
	}

	addEscalation(e: Omit<Escalation, "id" | "createdAt" | "status">): Escalation {
		// An FYI needs no answer, so it is born resolved and the open count means decisions waiting on Raja.
		const item: Escalation = { ...e, id: this.nextId("E"), createdAt: now(), status: e.level === "fyi" ? "resolved" : "open" };
		const all = this.escalations();
		all.push(item);
		this.writeJson("inbox.json", all);
		this.renderInbox(all);
		return item;
	}

	resolveEscalation(id: string, answer: string): Escalation | undefined {
		const all = this.escalations();
		const item = all.find((e) => e.id.toLowerCase() === id.toLowerCase());
		if (!item) return undefined;
		item.status = "resolved";
		item.answer = answer;
		item.resolvedAt = now();
		this.writeJson("inbox.json", all);
		this.renderInbox(all);
		return item;
	}

	private renderInbox(all: Escalation[]) {
		const open = all.filter((e) => e.status === "open");
		const lines = ["# Inbox", "", `Open: ${open.length}`, ""];
		for (const e of open) {
			lines.push(`## ${e.id} [${e.level}] ${e.title}`, "", e.details, "");
			if (e.options?.length) lines.push(`Options: ${e.options.join(" | ")}`, "");
			if (e.recommendation) lines.push(`Chief recommends: ${e.recommendation}`, "");
			if (e.worker) lines.push(`Worker: ${e.worker}`, "");
			lines.push(`_${e.createdAt}_`, "");
		}
		const fyis = all.filter((e) => e.level === "fyi").slice(-10);
		if (fyis.length) lines.push("## Recent FYIs (nothing to answer)", "", ...fyis.map((e) => `- ${e.id} ${e.title} _${e.createdAt.slice(0, 10)}_`), "");
		fs.writeFileSync(this.file("inbox.md"), `${lines.join("\n")}\n`);
	}

	// ---------- opportunities ----------

	addOpportunity(o: Omit<Opportunity, "id" | "ts">): Opportunity {
		const item: Opportunity = { ...o, id: this.nextId("O"), ts: now() };
		this.appendJsonl("opportunities.jsonl", item);
		const all = this.readJsonl<Opportunity>("opportunities.jsonl");
		const rank = (v: string) => ({ high: 0, med: 1, medium: 1, low: 2 })[v] ?? 3;
		const lines = ["# Opportunities", ""];
		for (const x of [...all].sort((a, b) => rank(a.value) - rank(b.value) || b.ts.localeCompare(a.ts))) {
			lines.push(`## ${x.id} ${x.title}`, "", `- domain: ${x.domain} · value: ${x.value} · effort: ${x.effort}${x.worker ? ` · from ${x.worker}` : ""}`);
			if (x.link) lines.push(`- link: ${x.link}`);
			lines.push("", x.summary, "");
			if (x.evidence) lines.push(`Evidence: ${x.evidence}`, "");
		}
		fs.writeFileSync(this.file("opportunities.md"), `${lines.join("\n")}\n`);
		return item;
	}

	// ---------- backlog ----------

	backlog(): BacklogItem[] {
		return this.readJson("backlog.json", [] as BacklogItem[]);
	}

	saveBacklog(items: BacklogItem[]) {
		this.writeJson("backlog.json", items);
	}

	newBacklogId(): string {
		return this.nextId("B");
	}
}
