/**
 * Thin wrapper over herdr-core's `hc` CLI, plus a resilient `hc events` follower.
 */
import { type ChildProcess, spawn } from "node:child_process";

export type HcStatus = { app?: string; state: string; kind?: string | null; msg?: string; title?: string };

/** Full terminal record (from `hc get` and `hc events`). */
export type HcTerminal = {
	address: string;
	name?: string | null;
	cwd: string;
	state: "live" | "finished";
	status?: HcStatus | null;
	turn?: number;
	parent?: string | null;
	notify?: boolean;
	labels?: Record<string, string>;
	template?: string | null;
	created_ms?: number;
	status_ms?: number | null;
	reason?: string | null;
	exit_code?: number | null;
	foreground?: { cwd?: string; name?: string } | null;
	first_message?: { sent: boolean; reason?: string | null; started?: boolean | null } | null;
};

/** Compact record from `hc ls`. */
export type HcListItem = {
	address: string;
	name?: string | null;
	agent?: string;
	cwd: string;
	state: string;
	status?: string;
	turn?: number;
	parent?: string | null;
	where?: string;
};

type ExecResult = { stdout: string; stderr: string; code: number; killed?: boolean };
export type Exec = (
	cmd: string,
	args: string[],
	opts?: { signal?: AbortSignal; timeout?: number; cwd?: string },
) => Promise<ExecResult>;

export class HcError extends Error {
	constructor(
		readonly args: string[],
		readonly result: ExecResult,
	) {
		let msg = result.stderr.trim() || result.stdout.trim() || `exit ${result.code}`;
		try {
			const parsed = JSON.parse(result.stderr);
			if (parsed?.error) msg = `${parsed.error.kind ?? "error"}: ${parsed.error.message}${parsed.error.hint ? ` (hint: ${typeof parsed.error.hint === "string" ? parsed.error.hint : JSON.stringify(parsed.error.hint)})` : ""}`;
		} catch {}
		super(`hc ${args[0]} failed: ${msg}`);
	}
}

export class Hc {
	constructor(private readonly exec: Exec) {}

	async json<T>(args: string[], opts?: { signal?: AbortSignal; timeout?: number }): Promise<T> {
		// --json must come before a "--" separator, otherwise it is passed on to the launched program.
		const sep = args.indexOf("--");
		const withJson = sep === -1 ? [...args, "--json"] : [...args.slice(0, sep), "--json", ...args.slice(sep)];
		const r = await this.exec("hc", withJson, { timeout: 60_000, ...opts });
		if (r.code !== 0) throw new HcError(args, r);
		return JSON.parse(r.stdout) as T;
	}

	async text(args: string[], opts?: { signal?: AbortSignal; timeout?: number }): Promise<string> {
		const r = await this.exec("hc", args, { timeout: 60_000, ...opts });
		if (r.code !== 0) throw new HcError(args, r);
		return r.stdout;
	}

	async list(label?: string): Promise<HcListItem[]> {
		const args = ["ls"];
		if (label) args.push("--label", label);
		const r = await this.json<{ terminals: HcListItem[] }>(args);
		return r.terminals ?? [];
	}

	get(t: string): Promise<HcTerminal> {
		return this.json<HcTerminal>(["get", t]);
	}
}

/**
 * Follows `hc events --json [filters]` and restarts it if it dies.
 * Calls onSnapshot with the initial terminal list and onEvent for every change.
 */
export class HcEventFollower {
	private child?: ChildProcess;
	private stopped = false;
	private restartTimer?: ReturnType<typeof setTimeout>;

	constructor(
		private readonly filterArgs: string[],
		private readonly handlers: {
			onSnapshot: (terminals: HcTerminal[]) => void;
			onEvent: (type: string, terminal: string, data: any) => void;
			onError?: (msg: string) => void;
		},
	) {}

	start() {
		this.stopped = false;
		this.spawn();
	}

	restart() {
		this.child?.kill();
	}

	stop() {
		this.stopped = true;
		if (this.restartTimer) clearTimeout(this.restartTimer);
		this.child?.kill();
		this.child = undefined;
	}

	private spawn() {
		if (this.stopped) return;
		const child = spawn("hc", ["events", "--json", ...this.filterArgs], { stdio: ["ignore", "pipe", "pipe"] });
		this.child = child;
		let buf = "";
		child.stdout?.setEncoding("utf8");
		child.stdout?.on("data", (chunk: string) => {
			buf += chunk;
			let i: number;
			while ((i = buf.indexOf("\n")) >= 0) {
				const line = buf.slice(0, i).trim();
				buf = buf.slice(i + 1);
				if (line) this.handleLine(line);
			}
		});
		let stderr = "";
		child.stderr?.setEncoding("utf8");
		child.stderr?.on("data", (c: string) => {
			stderr = (stderr + c).slice(-2000);
		});
		child.on("error", (err) => this.handlers.onError?.(`hc events failed to start: ${err.message}`));
		child.on("exit", (code) => {
			if (this.child === child) this.child = undefined;
			if (this.stopped) return;
			if (code && stderr.trim()) this.handlers.onError?.(`hc events exited (${code}): ${stderr.trim().slice(0, 300)}`);
			this.restartTimer = setTimeout(() => this.spawn(), 3000);
		});
	}

	private handleLine(line: string) {
		let msg: any;
		try {
			msg = JSON.parse(line);
		} catch {
			return;
		}
		if (Array.isArray(msg?.terminals)) {
			this.handlers.onSnapshot(msg.terminals as HcTerminal[]);
			return;
		}
		const p = msg?.params;
		if (p?.type && p?.terminal) this.handlers.onEvent(p.type, p.terminal, p.data ?? {});
	}
}
