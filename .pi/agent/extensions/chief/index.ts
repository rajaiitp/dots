/**
 * Chief of Staff: a pi extension that turns the pi session running in a Chief
 * project into an orchestrator of worker agents running under herdr-core (`hc`).
 *
 * A Chief project is any folder (or ancestor) holding `chief.config.json`, with
 * `missions.md`, `policy.md`, `templates/<worker>.md` and `state/` beside it.
 * `/chief-init` scaffolds one. Each project gets its own fleet label
 * (`chief.fleet=<folder>` unless configured), so several Chiefs can run at once.
 *
 * - Workers are pi agents started with `hc run --bg` and the fleet label.
 * - Workers report with `hc send <chief> "..."`; those arrive here as `<hc from=...>` input.
 * - An `hc events` follower wakes the Chief when a worker goes idle without
 *   reporting, gets blocked/errors/exits (when hc won't note us), or looks stuck.
 * - Tools wrap hc so every action is checked against the fleet and logged with a rationale.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { truncateTail } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { Hc, HcEventFollower, type HcStatus, type HcTerminal } from "./hc.ts";
import { type BacklogItem, type Config, defaultFleetLabel, defaultWorkerTemplate, expandHome, findRoot, Store } from "./store.ts";

const HC_TEMPLATES_DIR = path.join(process.env.HOME ?? "", ".config", "herdr-core", "templates");
const DEFAULTS_DIR = path.join(path.dirname(new URL(import.meta.url).pathname), "defaults");

type LiveTerm = {
	address: string;
	name?: string | null;
	cwd?: string;
	state: string;
	status?: HcStatus | null;
	parent?: string | null;
	notify?: boolean;
	labels: Record<string, string>;
	lastWorkStart?: number;
	lastStatusAt?: number;
};

type Notice = { key: string; worker?: string; text: string };

const NAME_RE = /^[a-z0-9_-]{1,32}$/;
const HC_FROM_RE = /<hc\s+from="([^"\s]+)[^"]*"/g;

export default function chief(pi: ExtensionAPI) {
	const hc = new Hc((cmd, args, opts) => pi.exec(cmd, args, opts));
	const me = process.env.HC_TERMINAL_ID;

	let store: Store | undefined;
	let active = false; // runtime (watcher, wakes) running in this process
	let ui: ExtensionContext["ui"] | undefined;
	let busy = false;
	let autopilot = true;
	let follower: HcEventFollower | undefined;
	let sweepTimer: ReturnType<typeof setInterval> | undefined;
	let flushTimer: ReturnType<typeof setTimeout> | undefined;

	const live = new Map<string, LiveTerm>();
	const pending: Notice[] = [];
	const graceTimers = new Map<string, ReturnType<typeof setTimeout>>();
	const lastReport = new Map<string, number>();
	const silentIdles = new Map<string, number>();
	const wakeTimes: number[] = [];

	const cfg = (): Config => store!.config();
	const fleetKV = () => {
		const [k, v] = cfg().fleetLabel.split("=");
		return { k, v };
	};
	const need = () => {
		if (!store) throw new Error("Chief state not initialised: run pi inside a Chief project (a folder with chief.config.json; /chief-init creates one).");
		return store;
	};
	const needHc = () => {
		if (!me) throw new Error("Not running inside herdr-core (HC_TERMINAL_ID is unset); worker control is unavailable.");
		return me;
	};
	/**
	 * `hc run <template>` needs the worker template in herdr-core's templates folder.
	 * The project owns the file; link it there if missing so each Chief ships its own.
	 */
	const ensureTemplate = (s: Store, name: string): string => {
		const projectTpl = path.join(s.root, "templates", `${name}.md`);
		const hcTpl = path.join(HC_TEMPLATES_DIR, `${name}.md`);
		if (!fs.existsSync(projectTpl)) {
			if (fs.existsSync(hcTpl)) return hcTpl;
			throw new Error(`Worker template not found: ${projectTpl} (nor ${hcTpl}). Add it or set workerTemplate in chief.config.json.`);
		}
		if (!fs.existsSync(hcTpl)) {
			fs.mkdirSync(HC_TEMPLATES_DIR, { recursive: true });
			fs.symlinkSync(projectTpl, hcTpl);
		}
		return projectTpl;
	};

	// ------------------------------------------------------------------ helpers

	const label = (t: { address: string; name?: string | null }) => (t.name ? `${t.address} ${t.name}` : t.address);

	const ago = (ms?: number) => {
		if (!ms) return "never";
		const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
		if (s < 90) return `${s}s ago`;
		if (s < 5400) return `${Math.round(s / 60)}m ago`;
		return `${(s / 3600).toFixed(1)}h ago`;
	};

	const desktop = (title: string, body: string, urgent = false) => {
		if (!store || !cfg().desktopNotifications) return;
		void pi.exec("notify-send", ["-a", "Chief", "-u", urgent ? "critical" : "normal", title, body.slice(0, 400)]).catch(() => {});
	};

	const decision = (action: string, summary: string, rationale?: string, worker?: string) =>
		need().logDecision({ action, summary, rationale, worker });

	async function ensureMember(t: string): Promise<HcTerminal> {
		const term = await hc.get(t);
		const { k, v } = fleetKV();
		if (term.labels?.[k] !== v) {
			throw new Error(`${t} is not in the fleet. Only manage fleet terminals; Raja can add one with /adopt ${t}.`);
		}
		if (term.state !== "live") throw new Error(`${t} has finished (${term.reason ?? "exited"}).`);
		return term;
	}

	function fleetLines(): string[] {
		const reg = store?.workers() ?? {};
		const rows = [...live.values()].filter((t) => t.state === "live");
		if (rows.length === 0) return ["(no live workers)"];
		return rows.map((t) => {
			const rec = reg[t.address];
			const st = t.status?.state ?? "?";
			const kind = t.status?.kind ? `/${t.status.kind}` : "";
			const mission = (rec?.mission ?? "").replace(/\s+/g, " ").slice(0, 70);
			return `${label(t)} [${st}${kind}] ${rec?.domain ?? ""} | ${mission} | last report ${ago(lastReport.get(t.address) ?? (rec?.lastReportAt ? Date.parse(rec.lastReportAt) : undefined))}`;
		});
	}

	function renderWidget() {
		if (!ui || !store) return;
		const rows = [...live.values()].filter((t) => t.state === "live");
		const count = (s: string) => rows.filter((t) => (t.status?.state ?? "") === s).length;
		const openInbox = store.escalations().filter((e) => e.status === "open").length;
		const openBacklog = store.backlog().filter((b) => b.status === "open").length;
		const head =
			`◆ Chief ${me ?? "(no hc)"} · autopilot ${autopilot ? "ON" : "OFF"} · workers ${rows.length}/${cfg().maxWorkers}` +
			` (${count("working")} working, ${count("idle") + count("done")} idle, ${count("blocked")} blocked)` +
			` · inbox ${openInbox} · backlog ${openBacklog}${pending.length ? ` · queued ${pending.length}` : ""}`;
		const body = rows.slice(0, 6).map((t) => {
			const rec = store!.workers()[t.address];
			return `  ${label(t).padEnd(22)} ${(t.status?.state ?? "?").padEnd(8)} ${(rec?.mission ?? "").replace(/\s+/g, " ").slice(0, 60)}`;
		});
		ui.setWidget("chief", [head, ...body]);
	}

	// ------------------------------------------------------------------ waking the Chief

	function notice(n: Notice) {
		if (!active) return;
		if (pending.some((p) => p.key === n.key)) return;
		pending.push(n);
		scheduleFlush();
		renderWidget();
	}

	function scheduleFlush() {
		if (!autopilot || !store) return;
		if (flushTimer) clearTimeout(flushTimer);
		flushTimer = setTimeout(flush, cfg().wakeDebounceSeconds * 1000);
	}

	function flush() {
		flushTimer = undefined;
		if (!active || !autopilot || busy || pending.length === 0) return;
		const hour = Date.now() - 3_600_000;
		while (wakeTimes.length && wakeTimes[0] < hour) wakeTimes.shift();
		if (wakeTimes.length >= cfg().maxAutoWakesPerHour) {
			setAutopilot(false);
			desktop("Chief paused", `Hit ${cfg().maxAutoWakesPerHour} auto-wakes in an hour. ${pending.length} event(s) queued. Type /autopilot on to resume.`, true);
			return;
		}
		wakeTimes.push(Date.now());
		const items = pending.splice(0);
		const content = [
			`[chief] ${items.length} fleet event(s):`,
			...items.map((i) => `- ${i.text}`),
			"",
			"Fleet now:",
			...fleetLines().map((l) => `  ${l}`),
		].join("\n");
		pi.sendMessage({ customType: "chief-wake", content, display: true, details: { items } }, { triggerTurn: true, deliverAs: "followUp" });
		renderWidget();
	}

	function setAutopilot(on: boolean) {
		autopilot = on;
		store?.setRuntime({ autopilot: on });
		if (on) scheduleFlush();
		renderWidget();
	}

	// ------------------------------------------------------------------ fleet events

	const hcNotesMe = (t: LiveTerm) => t.parent === me && t.notify !== false;

	function toLive(t: HcTerminal, prev?: LiveTerm): LiveTerm {
		return {
			address: t.address,
			name: t.name ?? prev?.name,
			cwd: t.cwd ?? prev?.cwd,
			state: t.state ?? prev?.state ?? "live",
			status: t.status ?? prev?.status ?? null,
			parent: t.parent ?? prev?.parent ?? null,
			notify: t.notify ?? prev?.notify,
			labels: t.labels ?? prev?.labels ?? {},
			lastWorkStart: t.status?.state === "working" ? (prev?.lastWorkStart ?? Date.now()) : prev?.lastWorkStart,
			lastStatusAt: Date.now(),
		};
	}

	function onSnapshot(terms: HcTerminal[]) {
		live.clear();
		for (const t of terms) if (t.address !== me) live.set(t.address, toLive(t));
		renderWidget();
	}

	function scheduleGrace(addr: string) {
		const old = graceTimers.get(addr);
		if (old) clearTimeout(old);
		graceTimers.set(
			addr,
			setTimeout(() => {
				graceTimers.delete(addr);
				const t = live.get(addr);
				if (!t || t.state !== "live") return;
				const st = t.status?.state;
				if (st !== "idle" && st !== "done") return;
				// Reported during its latest working stretch? Then the report already woke us.
				if ((lastReport.get(addr) ?? 0) >= (t.lastWorkStart ?? 0)) {
					silentIdles.delete(addr);
					return;
				}
				const n = (silentIdles.get(addr) ?? 0) + 1;
				silentIdles.set(addr, n);
				const max = cfg().maxSilentIdlesPerWorker;
				if (n > max + 1) return;
				notice({
					key: `idle:${addr}`,
					worker: addr,
					text:
						n > max
							? `${label(t)} keeps going idle without reporting (${n}x). I'll stop waking you for it until it reports; check it with worker_read or stop it.`
							: `${label(t)} went idle without reporting. Read its screen (worker_read), then answer it, assign the next task, or stop it.`,
				});
			}, cfg().idleGraceSeconds * 1000),
		);
	}

	function onEvent(type: string, addr: string, data: any) {
		if (addr === me) return;
		const prev = live.get(addr);
		switch (type) {
			case "created":
				live.set(addr, toLive(data as HcTerminal));
				break;
			case "labels": {
				if (!prev) break;
				prev.labels = { ...prev.labels, ...(data.labels ?? {}) };
				const { k, v } = fleetKV();
				if (prev.labels[k] !== v) live.delete(addr);
				break;
			}
			case "status": {
				if (!prev) break;
				const before = prev.status?.state;
				const status: HcStatus | null = data.status ?? null;
				const st = status?.state;
				prev.status = status;
				prev.lastStatusAt = Date.now();
				if (st === "working" && before !== "working") prev.lastWorkStart = Date.now();
				if (st === "working") {
					const g = graceTimers.get(addr);
					if (g) clearTimeout(g);
					graceTimers.delete(addr);
				}
				if ((st === "idle" || st === "done") && (before === "working" || before === "blocked")) scheduleGrace(addr);
				if ((st === "blocked" || st === "error") && before !== st && !hcNotesMe(prev)) {
					const why = [status?.kind, status?.msg].filter(Boolean).join(": ");
					notice({
						key: `${st}:${addr}`,
						worker: addr,
						text: `${label(prev)} is ${st}${why ? ` (${why})` : ""}. Read its screen; permission prompts are Tier C.`,
					});
				}
				break;
			}
			case "finished":
				if (!prev) break;
				prev.state = "finished";
				store?.upsertWorker(addr, { endedAt: new Date().toISOString() });
				if (!hcNotesMe(prev)) {
					notice({ key: `exit:${addr}`, worker: addr, text: `${label(prev)} exited (${data.reason ?? "?"}, code ${data.exit_code ?? "?"}).` });
				}
				break;
			case "removed":
				live.delete(addr);
				break;
			case "foreground":
				if (prev && data.cwd) prev.cwd = data.cwd;
				break;
		}
		renderWidget();
	}

	function sweep() {
		if (!active || !store) return;
		const c = cfg();
		const rows = [...live.values()].filter((t) => t.state === "live");
		const idle = rows.filter(
			(t) =>
				(t.status?.state === "idle" || t.status?.state === "done") &&
				!graceTimers.has(t.address) &&
				(silentIdles.get(t.address) ?? 0) <= c.maxSilentIdlesPerWorker,
		);
		const openBacklog = store.backlog().filter((b) => b.status === "open").length;
		if (idle.length) {
			notice({
				key: "sweep:idle",
				text: `Sweep: idle workers ${idle.map(label).join(", ")}. Give each a next task (${openBacklog} open backlog items) or stop it.`,
			});
		}
		for (const t of rows) {
			if (t.status?.state !== "working" || !t.lastWorkStart) continue;
			const mins = (Date.now() - t.lastWorkStart) / 60_000;
			const lr = lastReport.get(t.address) ?? 0;
			if (mins >= c.staleWorkingMinutes && lr < Date.now() - c.staleWorkingMinutes * 60_000) {
				notice({
					key: `stale:${t.address}`,
					worker: t.address,
					text: `${label(t)} has been working ${Math.round(mins)} min without reporting. Check it's on track (worker_read).`,
				});
			}
		}
		if (rows.length < c.targetWorkers && store.missionsActive()) {
			notice({
				key: "sweep:capacity",
				text: `Fleet has ${rows.length}/${c.targetWorkers} target workers and missions are active. Spawn from the backlog or missions.md.`,
			});
		}
	}

	// ------------------------------------------------------------------ lifecycle

	function acquireLock(root: string): boolean {
		const lock = path.join(root, "state", "chief.lock");
		try {
			const held = JSON.parse(fs.readFileSync(lock, "utf8"));
			if (held?.pid && held.pid !== process.pid) {
				try {
					process.kill(held.pid, 0);
					return false; // another live Chief
				} catch {}
			}
		} catch {}
		fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, address: me, since: new Date().toISOString() }));
		return true;
	}

	function releaseLock() {
		if (!store) return;
		const lock = path.join(store.stateDir, "chief.lock");
		try {
			const held = JSON.parse(fs.readFileSync(lock, "utf8"));
			if (held?.pid === process.pid) fs.unlinkSync(lock);
		} catch {}
	}

	pi.on("session_start", async (_event, ctx) => {
		const root = findRoot(ctx.cwd);
		if (!root) return;
		store = new Store(root);
		ui = ctx.hasUI ? ctx.ui : undefined;
		autopilot = store.runtime().autopilot ?? cfg().autopilot;

		const interactive = ctx.mode === "tui" || process.env.CHIEF_FORCE === "1";
		if (!interactive || !me) {
			if (ctx.hasUI && !me) ctx.ui.notify("Chief: not inside herdr-core (no HC_TERMINAL_ID), so the fleet runtime is off.", "warning");
			renderWidget();
			return;
		}
		// A worker that happens to run in this folder must not act as a Chief.
		try {
			const self = await hc.get(me);
			const { k, v } = fleetKV();
			if (self.labels?.[k] === v) return;
		} catch {}
		if (!acquireLock(root)) {
			ctx.ui.notify("Chief: another Chief is already running for this project, so this one only observes.", "warning");
			renderWidget();
			return;
		}

		active = true;
		// Tests can inject a fake follower; production always uses hc events.
		const makeFollower: (args: string[], h: ConstructorParameters<typeof HcEventFollower>[1]) => HcEventFollower =
			(globalThis as any).__chiefFollowerFactory ?? ((args, h) => new HcEventFollower(args, h));
		follower = makeFollower(["--label", cfg().fleetLabel], {
			onSnapshot,
			onEvent,
			onError: (m) => ui?.notify(`Chief: ${m}`, "warning"),
		});
		follower.start();
		sweepTimer = setInterval(sweep, Math.max(1, cfg().sweepMinutes) * 60_000);
		pi.setSessionName?.("Chief");
		renderWidget();
	});

	pi.on("session_shutdown", async () => {
		active = false;
		follower?.stop();
		follower = undefined;
		if (sweepTimer) clearInterval(sweepTimer);
		if (flushTimer) clearTimeout(flushTimer);
		for (const t of graceTimers.values()) clearTimeout(t);
		graceTimers.clear();
		releaseLock();
		ui?.setWidget("chief", undefined);
		ui = undefined;
	});

	pi.on("agent_start", async () => {
		busy = true;
	});

	pi.on("agent_settled", async () => {
		busy = false;
		if (pending.length) scheduleFlush();
		renderWidget();
	});

	// Record worker reports that hc types into this terminal.
	pi.on("input", async (event) => {
		if (!store) return { action: "continue" as const };
		for (const m of event.text.matchAll(HC_FROM_RE)) {
			const addr = m[1];
			const t = Date.now();
			lastReport.set(addr, t);
			silentIdles.delete(addr);
			const g = graceTimers.get(addr);
			if (g) clearTimeout(g);
			graceTimers.delete(addr);
			// Drop queued notices about this worker; its own message supersedes them.
			for (let i = pending.length - 1; i >= 0; i--) if (pending[i].worker === addr) pending.splice(i, 1);
			if (store.workers()[addr]) store.upsertWorker(addr, { lastReportAt: new Date(t).toISOString() });
			store.logMessage({ dir: "in", peer: addr, text: event.text.slice(0, 4000) });
		}
		renderWidget();
		return { action: "continue" as const };
	});

	// Policy and missions are re-read before every run so edits apply immediately.
	pi.on("before_agent_start", async (event) => {
		if (!store) return;
		const opts = event.systemPromptOptions;
		opts.sections ??= {};
		opts.sections.chief_policy = store.readRootText("policy.md").trim();
		opts.sections.chief_missions = store.readRootText("missions.md").trim();
		const c = cfg();
		opts.sections.chief_runtime = [
			`Chief address: ${me ?? "unknown (not inside herdr-core)"}. Fleet label: ${c.fleetLabel}.`,
			`Fleet limits: max ${c.maxWorkers} workers, target ${c.targetWorkers}. Worker template: ${c.workerTemplate}.`,
			`State folder: ${store.stateDir} (inbox.md, opportunities.md, decisions.jsonl, reports/).`,
		].join("\n");
	});

	// ------------------------------------------------------------------ tools

	const text = (s: string, details: Record<string, unknown> = {}) => ({ content: [{ type: "text" as const, text: s }], details });

	pi.registerTool({
		name: "fleet",
		label: "Fleet",
		description: "List the Chief's live workers (status, mission, last report), open escalations, and backlog size.",
		promptSnippet: "See every worker's status, mission and last report, plus inbox and backlog counts",
		promptGuidelines: ["Use fleet before summarizing status to Raja or deciding where to send work."],
		parameters: Type.Object({}),
		async execute() {
			const s = need();
			const reg = s.workers();
			let rows: string[] = [];
			if (me) {
				const items = await hc.list(cfg().fleetLabel);
				rows = items.map((i) => {
					const rec = reg[i.address];
					const lr = lastReport.get(i.address) ?? (rec?.lastReportAt ? Date.parse(rec.lastReportAt) : undefined);
					return `- ${label(i)} [${i.status ?? "?"}] cwd=${i.cwd} domain=${rec?.domain ?? "?"} turn=${i.turn ?? 0} last-report=${ago(lr)}\n  mission: ${(rec?.mission ?? "(unknown)").replace(/\s+/g, " ").slice(0, 300)}`;
				});
			}
			const inbox = s.escalations().filter((e) => e.status === "open");
			const backlog = s.backlog().filter((b) => b.status === "open");
			const out = [
				`Autopilot: ${autopilot ? "on" : "off"} · queued events: ${pending.length} · missions: ${s.missionsActive() ? "active" : "DRAFT"}`,
				`Workers (${rows.length}/${cfg().maxWorkers}):`,
				...(rows.length ? rows : ["(none)"]),
				`Open escalations (${inbox.length}): ${inbox.map((e) => `${e.id} ${e.title}`).join("; ") || "none"}`,
				`Open backlog (${backlog.length}): ${backlog.slice(0, 10).map((b) => `${b.id} p${b.priority} ${b.title}`).join("; ") || "none"}`,
			];
			return text(out.join("\n"));
		},
	});

	pi.registerTool({
		name: "worker_spawn",
		label: "Spawn worker",
		description:
			"Start a new worker agent (pi, via the project's worker hc template) in a folder with a mission. It reports back to the Chief with hc send.",
		promptSnippet: "Start a worker agent in a folder with a mission",
		promptGuidelines: [
			"Use worker_spawn only within fleet limits, and give one worker per repo or topic.",
			"A worker_spawn mission must state the goal, scope, constraints and definition of done.",
		],
		parameters: Type.Object({
			name: Type.String({ description: "Unique short name, a-z 0-9 - _ (max 32), e.g. code-matriz" }),
			cwd: Type.String({ description: "Folder to work in (absolute or ~/...)" }),
			domain: StringEnum(["code", "research", "web", "other"] as const),
			mission: Type.String({ description: "Goal, scope, constraints, definition of done" }),
			rationale: Type.String({ description: "Why this worker, now" }),
			model: Type.Optional(Type.String({ description: "Optional pi --model pattern; default is the user's default model" })),
		}),
		async execute(_id, p, signal) {
			const s = need();
			const chiefAddr = needHc();
			if (!NAME_RE.test(p.name)) throw new Error(`Invalid name "${p.name}": use 1-32 chars of a-z 0-9 - _`);
			const cwd = path.resolve(expandHome(p.cwd));
			if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) throw new Error(`Folder not found: ${cwd}`);
			const c = cfg();
			const liveNow = (await hc.list(c.fleetLabel)).filter((t) => t.state === "live");
			if (liveNow.length >= c.maxWorkers) {
				throw new Error(`Fleet is full (${liveNow.length}/${c.maxWorkers}). Stop or reuse a worker, or ask Raja to raise maxWorkers.`);
			}
			const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
			const reportPath = path.join(s.reportsDir, `${stamp}-${p.name}.md`);
			const task = [
				`Chief: ${chiefAddr} (reach it with: hc send ${chiefAddr} "...")`,
				`Domain: ${p.domain}`,
				`Report file: ${reportPath}`,
				"",
				"Mission:",
				p.mission,
			].join("\n");

			const tplPath = ensureTemplate(s, c.workerTemplate);
			const base = ["run", "--bg", "--outlive-parent", "--name", p.name, "--cwd", cwd, "--label", c.fleetLabel, "--label", `chief.domain=${p.domain}`];
			let argv: string[];
			if (p.model) {
				// Direct launch so a model can be chosen; the protocol text comes from the template body.
				const tpl = fs.readFileSync(tplPath, "utf8").replace(/^---[\s\S]*?---\s*/, "");
				argv = [...base, "--", "pi", "--model", p.model, `${tpl}\n\n${task}`];
			} else {
				argv = [...base, c.workerTemplate, task];
			}
			const res = await hc.json<HcTerminal>(argv, { signal, timeout: 120_000 });
			s.upsertWorker(res.address, {
				name: p.name,
				cwd,
				domain: p.domain,
				mission: p.mission,
				reportPath,
				startedAt: new Date().toISOString(),
				lastAssignedAt: new Date().toISOString(),
			});
			decision("spawn", `${p.name} (${res.address}) in ${cwd}: ${p.mission.slice(0, 200)}`, p.rationale, res.address);
			const fm = res.first_message;
			const warn = fm && fm.sent === false ? `\nWARNING: the first task was NOT delivered (${fm.reason ?? "unknown"}). Use worker_read, then worker_tell.` : "";
			return text(`Spawned ${p.name} as ${res.address} in ${cwd}.\nReport file: ${reportPath}${warn}`, { address: res.address });
		},
	});

	pi.registerTool({
		name: "worker_tell",
		label: "Tell worker",
		description:
			"Send a message to a fleet worker: answer its question, redirect it, or assign the next task. Typed into its terminal (queued as steering if it is busy).",
		promptSnippet: "Answer, redirect, or assign work to a worker",
		promptGuidelines: [
			"Use worker_tell with kind 'assign' when giving a worker a new task; that gives it a fresh report file.",
			"worker_tell refuses blocked workers; inspect them with worker_read and escalate permission prompts.",
		],
		parameters: Type.Object({
			worker: Type.String({ description: "Address (t7) or name" }),
			kind: StringEnum(["answer", "direction", "assign", "info"] as const),
			message: Type.String(),
			rationale: Type.String({ description: "Why this is the right call (logged for Raja)" }),
			mission: Type.Optional(Type.String({ description: "For kind=assign: one-line summary of the new mission" })),
		}),
		async execute(_id, p, signal) {
			const s = need();
			needHc();
			const term = await ensureMember(p.worker);
			if (term.status?.state === "blocked") {
				throw new Error(
					`${label(term)} is blocked (${term.status.kind ?? "dialog"}: ${term.status.msg ?? ""}). Read it with worker_read. Answer question dialogs with worker_keys; escalate permission prompts to Raja.`,
				);
			}
			let msg = p.message;
			if (p.kind === "assign") {
				const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
				const reportPath = path.join(s.reportsDir, `${stamp}-${term.name ?? term.address}.md`);
				msg += `\n\nReport file: ${reportPath}`;
				s.upsertWorker(term.address, {
					mission: p.mission ?? p.message.slice(0, 300),
					reportPath,
					lastAssignedAt: new Date().toISOString(),
				});
			}
			const r = await hc.json<{ started?: boolean | null; status?: string | null }>(["send", term.address, msg], { signal, timeout: 150_000 });
			s.logMessage({ dir: "out", peer: term.address, text: msg });
			decision(p.kind, `to ${label(term)}: ${p.message.slice(0, 300)}`, p.rationale, term.address);
			silentIdles.delete(term.address);
			return text(`Sent to ${label(term)} (status was ${r.status ?? "?"}; started working: ${r.started ?? "unknown"}).`);
		},
	});

	pi.registerTool({
		name: "worker_read",
		label: "Read worker",
		description: "Read a worker's screen and recent history, plus its status. Use it to understand a problem before deciding.",
		promptSnippet: "Read a worker's screen and history to understand its situation",
		parameters: Type.Object({
			worker: Type.String({ description: "Address (t7) or name" }),
			lines: Type.Optional(Type.Integer({ minimum: 0, maximum: 2000, description: "History lines above the screen (default 80)" })),
		}),
		async execute(_id, p, signal) {
			needHc();
			const term = await hc.get(p.worker);
			const screen = await hc.text(["read", term.address, "--lines", String(p.lines ?? 80)], { signal });
			const tr = truncateTail(screen, { maxLines: 400, maxBytes: 30_000 });
			const st = term.status;
			const head = `${label(term)} state=${term.state} status=${st?.state ?? "none"}${st?.kind ? ` kind=${st.kind}` : ""}${st?.msg ? ` msg="${st.msg}"` : ""} cwd=${term.foreground?.cwd ?? term.cwd} turn=${term.turn ?? 0}`;
			return text(`${head}\n${tr.truncated ? "[…earlier output truncated]\n" : ""}${tr.content}`);
		},
	});

	pi.registerTool({
		name: "worker_keys",
		label: "Worker keys",
		description:
			"Press keys in a worker's terminal, e.g. to pick an option in a question dialog (down, enter, esc, tab, a...). Refuses permission prompts.",
		promptSnippet: "Press keys in a worker's interactive question dialog",
		promptGuidelines: ["Use worker_keys only after worker_read shows exactly which keys answer the dialog."],
		parameters: Type.Object({
			worker: Type.String(),
			keys: Type.Array(Type.String(), { minItems: 1, maxItems: 20 }),
			rationale: Type.String(),
		}),
		async execute(_id, p, signal) {
			needHc();
			const term = await ensureMember(p.worker);
			if (term.status?.state === "blocked" && term.status.kind === "permission") {
				throw new Error(`${label(term)} is at a permission prompt. That is Tier C: escalate to Raja.`);
			}
			await hc.json(["keys", term.address, ...p.keys], { signal });
			decision("keys", `${label(term)}: ${p.keys.join(" ")}`, p.rationale, term.address);
			return text(`Pressed ${p.keys.join(" ")} in ${label(term)}.`);
		},
	});

	pi.registerTool({
		name: "worker_stop",
		label: "Stop worker",
		description: "Interrupt a worker's current turn (keeps it alive), or kill and remove it.",
		promptSnippet: "Interrupt or retire a worker",
		parameters: Type.Object({
			worker: Type.String(),
			mode: StringEnum(["interrupt", "kill"] as const),
			rationale: Type.String(),
		}),
		async execute(_id, p, signal) {
			const s = need();
			needHc();
			const term = await ensureMember(p.worker);
			if (p.mode === "interrupt") {
				const r = await hc.json(["interrupt", term.address], { signal, timeout: 30_000 });
				decision("interrupt", label(term), p.rationale, term.address);
				return text(`Interrupted ${label(term)}: ${JSON.stringify(r)}`);
			}
			await hc.json(["kill", term.address], { signal });
			try {
				await hc.json(["rm", term.address], { signal });
			} catch {}
			s.upsertWorker(term.address, { endedAt: new Date().toISOString() });
			live.delete(term.address);
			decision("kill", label(term), p.rationale, term.address);
			renderWidget();
			return text(`Stopped and removed ${label(term)}.`);
		},
	});

	pi.registerTool({
		name: "escalate",
		label: "Escalate",
		description:
			"Put a decision (or an FYI) in Raja's inbox and send him a desktop notification. Use for Tier C decisions and Tier B notices.",
		promptSnippet: "Ask Raja for a decision, or tell him about one (inbox plus notification)",
		promptGuidelines: [
			"Use escalate with level 'decision' for anything Tier C in policy.md; include options and your recommendation.",
			"After escalate, tell the affected worker (worker_tell) to park that thread and continue with safe work.",
		],
		parameters: Type.Object({
			level: StringEnum(["decision", "fyi"] as const),
			title: Type.String({ description: "One line" }),
			details: Type.String({ description: "Context Raja needs to decide in under a minute" }),
			options: Type.Optional(Type.Array(Type.String())),
			recommendation: Type.Optional(Type.String()),
			worker: Type.Optional(Type.String()),
		}),
		async execute(_id, p) {
			const s = need();
			const e = s.addEscalation(p);
			decision(`escalate-${p.level}`, `${e.id} ${p.title}`, p.recommendation, p.worker);
			desktop(`${p.level === "decision" ? "Decision needed" : "FYI"} · ${e.id}`, `${p.title}\n${p.recommendation ? `Chief recommends: ${p.recommendation}` : ""}`, p.level === "decision");
			renderWidget();
			return text(`Escalated as ${e.id} (${p.level}). Raja sees it in state/inbox.md and as a notification.`, { id: e.id });
		},
	});

	pi.registerTool({
		name: "resolve",
		label: "Resolve escalation",
		description: "Record Raja's answer to an escalation (E-number). Then relay it to the worker with worker_tell.",
		promptSnippet: "Record Raja's answer to an escalation",
		parameters: Type.Object({ id: Type.String({ description: "e.g. E3" }), answer: Type.String() }),
		async execute(_id, p) {
			const s = need();
			const e = s.resolveEscalation(p.id, p.answer);
			if (!e) throw new Error(`No escalation ${p.id}`);
			decision("resolve", `${e.id} ${e.title} -> ${p.answer}`, "Raja's decision", e.worker);
			renderWidget();
			return text(`Resolved ${e.id}.${e.worker ? ` Relay to worker ${e.worker} with worker_tell.` : ""}`);
		},
	});

	pi.registerTool({
		name: "opportunity",
		label: "Record opportunity",
		description: "Record an opportunity found by a worker (or yourself) in state/opportunities.md, ranked by value.",
		promptSnippet: "Record a vetted opportunity for Raja",
		promptGuidelines: ["Use opportunity only for vetted findings with evidence, not raw worker claims."],
		parameters: Type.Object({
			title: Type.String(),
			domain: StringEnum(["code", "research", "web", "other"] as const),
			summary: Type.String({ description: "What it is and why it matters to Raja" }),
			evidence: Type.Optional(Type.String()),
			link: Type.Optional(Type.String({ description: "URL, file path, or branch" })),
			value: StringEnum(["low", "med", "high"] as const),
			effort: StringEnum(["low", "med", "high"] as const),
			worker: Type.Optional(Type.String()),
		}),
		async execute(_id, p) {
			const s = need();
			const o = s.addOpportunity(p);
			decision("opportunity", `${o.id} ${p.title} (value ${p.value}, effort ${p.effort})`, undefined, p.worker);
			return text(`Recorded ${o.id}.`, { id: o.id });
		},
	});

	pi.registerTool({
		name: "backlog",
		label: "Backlog",
		description: "Manage the work queue that keeps workers busy: list, add, take (assign to a worker), done, drop.",
		promptSnippet: "Queue, take, and close work items for workers",
		parameters: Type.Object({
			action: StringEnum(["list", "add", "take", "done", "drop"] as const),
			id: Type.Optional(Type.String()),
			title: Type.Optional(Type.String()),
			domain: Type.Optional(StringEnum(["code", "research", "web", "other"] as const)),
			cwd: Type.Optional(Type.String()),
			details: Type.Optional(Type.String()),
			priority: Type.Optional(Type.Integer({ minimum: 1, maximum: 3, description: "1 = highest" })),
			worker: Type.Optional(Type.String({ description: "For take: the worker it goes to" })),
		}),
		async execute(_id, p) {
			const s = need();
			const items = s.backlog();
			const ts = new Date().toISOString();
			const fmt = (b: BacklogItem) =>
				`${b.id} [${b.status}] p${b.priority} ${b.domain} ${b.title}${b.cwd ? ` (${b.cwd})` : ""}${b.worker ? ` → ${b.worker}` : ""}${b.details ? `\n   ${b.details.slice(0, 200)}` : ""}`;
			if (p.action === "list") {
				const open = items.filter((b) => b.status === "open" || b.status === "taken").sort((a, b) => a.priority - b.priority);
				return text(open.length ? open.map(fmt).join("\n") : "Backlog is empty.");
			}
			if (p.action === "add") {
				if (!p.title) throw new Error("title is required");
				const b: BacklogItem = {
					id: s.newBacklogId(),
					title: p.title,
					domain: p.domain ?? "other",
					cwd: p.cwd,
					details: p.details,
					priority: p.priority ?? 2,
					status: "open",
					createdAt: ts,
					updatedAt: ts,
				};
				items.push(b);
				s.saveBacklog(items);
				renderWidget();
				return text(`Added ${fmt(b)}`);
			}
			const b = items.find((x) => x.id.toLowerCase() === (p.id ?? "").toLowerCase());
			if (!b) throw new Error(`No backlog item ${p.id}`);
			b.status = p.action === "take" ? "taken" : p.action === "done" ? "done" : "dropped";
			if (p.worker) b.worker = p.worker;
			b.updatedAt = ts;
			s.saveBacklog(items);
			renderWidget();
			return text(`Updated ${fmt(b)}`);
		},
	});

	// ------------------------------------------------------------------ commands

	pi.registerCommand("fleet", {
		description: "Show the Chief's fleet (no LLM call)",
		handler: async (_args, ctx) => {
			if (!store) return ctx.ui.notify("Chief: not in a Chief project (no chief.config.json). Run /chief-init.", "warning");
			const inbox = store.escalations().filter((e) => e.status === "open");
			ctx.ui.notify(
				[`autopilot ${autopilot ? "ON" : "OFF"} · queued ${pending.length}`, ...fleetLines(), `inbox: ${inbox.map((e) => `${e.id} ${e.title}`).join("; ") || "empty"}`].join("\n"),
				"info",
			);
		},
	});

	pi.registerCommand("autopilot", {
		description: "on | off: let fleet events wake the Chief automatically",
		getArgumentCompletions: (prefix) => ["on", "off"].filter((x) => x.startsWith(prefix)).map((x) => ({ value: x, label: x })),
		handler: async (args, ctx) => {
			const a = args.trim().toLowerCase();
			const on = a === "" ? !autopilot : a === "on";
			if (on) wakeTimes.length = 0;
			setAutopilot(on);
			ctx.ui.notify(`Chief autopilot ${on ? "ON" : "OFF"}${pending.length ? ` (${pending.length} queued)` : ""}`, "info");
		},
	});

	pi.registerCommand("inbox", {
		description: "List open escalations waiting on you",
		handler: async (_args, ctx) => {
			if (!store) return;
			const open = store.escalations().filter((e) => e.status === "open");
			ctx.ui.notify(
				open.length
					? open.map((e) => `${e.id} [${e.level}] ${e.title}${e.recommendation ? `\n   rec: ${e.recommendation}` : ""}`).join("\n")
					: "Inbox empty.",
				"info",
			);
		},
	});

	pi.registerCommand("brief", {
		description: "Ask the Chief for a concise brief",
		handler: async (_args, ctx) => {
			await ctx.waitForIdle();
			pi.sendUserMessage(
				"Brief me: what each worker is doing, decisions you made since the last brief (state/decisions.jsonl), open escalations, and the top opportunities. Max 15 lines.",
			);
		},
	});

	pi.registerCommand("sweep", {
		description: "Run the fleet sweep now (idle, stuck, capacity)",
		handler: async (_args, ctx) => {
			sweep();
			ctx.ui.notify(`Sweep queued ${pending.length} event(s).`, "info");
		},
	});

	pi.registerCommand("peek", {
		description: "Peek at a worker in the Herdr window: /peek <t|name>",
		handler: async (args, ctx) => {
			const t = args.trim();
			if (!t) return ctx.ui.notify("Usage: /peek <worker>", "warning");
			const term = await hc.get(t).catch(() => undefined);
			const r = await pi.exec("herdr-app", ["do", "terminal.peek", JSON.stringify({ terminal: term?.address ?? t })]);
			if (r.code !== 0) ctx.ui.notify(`peek failed: ${r.stderr || r.stdout}`, "error");
		},
	});

	pi.registerCommand("adopt", {
		description: "Add an existing agent terminal to the fleet: /adopt <t> [domain]",
		handler: async (args, ctx) => {
			if (!store) return;
			const [t, domain = "other"] = args.trim().split(/\s+/);
			if (!t) return ctx.ui.notify("Usage: /adopt <t> [domain]", "warning");
			const term = await hc.get(t);
			await hc.json(["label", term.address, cfg().fleetLabel, `chief.domain=${domain}`]);
			store.upsertWorker(term.address, { name: term.name ?? undefined, cwd: term.cwd, domain, mission: "(adopted; ask it what it is doing)" });
			decision("adopt", label(term), "Raja adopted it", term.address);
			follower?.restart();
			ctx.ui.notify(`Adopted ${label(term)}.`, "info");
		},
	});

	pi.registerCommand("release", {
		description: "Remove a terminal from the fleet without stopping it: /release <t>",
		handler: async (args, ctx) => {
			if (!store) return;
			const t = args.trim();
			if (!t) return ctx.ui.notify("Usage: /release <t>", "warning");
			const term = await hc.get(t);
			await hc.json(["label", term.address, `${fleetKV().k}=`]);
			live.delete(term.address);
			decision("release", label(term), "Raja released it", term.address);
			renderWidget();
			ctx.ui.notify(`Released ${label(term)}.`, "info");
		},
	});

	pi.registerCommand("chief-init", {
		description: "Turn the current folder into a Chief project with its own fleet: /chief-init [fleet-name]",
		handler: async (args, ctx) => {
			const root = ctx.cwd;
			const existing = findRoot(root);
			if (existing) return ctx.ui.notify(`Already a Chief project: ${existing}`, "warning");
			const name = args.trim() || undefined;
			if (name && !NAME_RE.test(name)) return ctx.ui.notify(`Fleet name must match ${NAME_RE}`, "warning");
			const fleetLabel = name ? `chief.fleet=${name}` : defaultFleetLabel(root);
			const workerTemplate = name ? `${name}-worker` : defaultWorkerTemplate(root);
			if (fs.existsSync(path.join(HC_TEMPLATES_DIR, `${workerTemplate}.md`))) {
				return ctx.ui.notify(`herdr-core already has a template named ${workerTemplate}; pick another fleet name: /chief-init <name>`, "warning");
			}
			const write = (rel: string, text: string) => {
				const p = path.join(root, rel);
				if (fs.existsSync(p)) return false;
				fs.mkdirSync(path.dirname(p), { recursive: true });
				fs.writeFileSync(p, text);
				return true;
			};
			const def = (f: string) => fs.readFileSync(path.join(DEFAULTS_DIR, f), "utf8");
			const slug = fleetLabel.split("=")[1];
			const config = { maxWorkers: 3, targetWorkers: 2, workerTemplate, fleetLabel, autopilot: true, desktopNotifications: true };
			const made = [
				write("chief.config.json", `${JSON.stringify(config, null, 2)}\n`) && "chief.config.json",
				write("policy.md", def("policy.md")) && "policy.md",
				write("missions.md", def("missions.md").replaceAll("{{name}}", slug)) && "missions.md",
				write(`templates/${workerTemplate}.md`, def("worker.md").replaceAll("{{name}}", workerTemplate).replaceAll("{{fleet}}", slug)) && `templates/${workerTemplate}.md`,
			].filter(Boolean);
			fs.mkdirSync(path.join(root, "state", "reports"), { recursive: true });
			ctx.ui.notify(
				[`Chief project created in ${root} (fleet ${fleetLabel}).`, `Wrote: ${made.join(", ") || "nothing new"}; state/ ready.`, "Fill in missions.md, then restart pi here (inside a Herdr terminal) to start the Chief."].join("\n"),
				"info",
			);
		},
	});
}
