/**
 * Shows Antigravity's Gemini Models 5h and weekly remaining quota in the footer
 * alongside `pi-usage.quota` (so both pools stay visible while the UI runs on
 * `google-ai-ultra`).
 *
 * Uses `agy --print /usage --output-format json` (zero tokens) with a shared
 * cache file so multiple Pi sessions do not spawn redundant `agy` calls.
 */
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { promisify } from "node:util";
import { type ExtensionAPI, type ExtensionContext, getAgentDir } from "@earendil-works/pi-coding-agent";

const execFileAsync = promisify(execFile);

const STATUS_KEY = "agy-quota";
const REFRESH_MS = 3 * 60 * 1000;
const COUNTDOWN_TICK_MS = 60 * 1000;
const STALE_LOCK_MS = 60 * 1000;
const MAX_JITTER_MS = 15 * 1000;
const LOCK_BUSY_RETRY_MS = 15 * 1000;
const AGY_BIN = process.env.AGY_BIN || "/home/raja/.local/bin/agy";
const CACHE_FILE = path.join(getAgentDir(), "tmp", "agy-quota.json");
const LOCK_FILE = path.join(getAgentDir(), "tmp", "agy-quota.lock");
const SECONDS_PER_DAY = 86_400;

export interface QuotaLock {
	lockPath: string;
	pid: number;
	timestamp: number;
	token: string;
}

let lockSeq = 0;

export function isPidAlive(pid: number): boolean {
	if (!Number.isInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (err) {
		return (err as NodeJS.ErrnoException)?.code === "EPERM";
	}
}

function isLockStale(lockPath: string, now: number, staleMs: number): boolean {
	let stat: fs.Stats;
	let raw: string;
	try {
		stat = fs.statSync(lockPath);
		raw = fs.readFileSync(lockPath, "utf8");
	} catch (err) {
		return (err as NodeJS.ErrnoException)?.code === "ENOENT";
	}
	try {
		const parsed = JSON.parse(raw) as { pid?: unknown; timestamp?: unknown; ts?: unknown };
		const pid = typeof parsed.pid === "number" ? parsed.pid : NaN;
		const ts =
			typeof parsed.timestamp === "number"
				? parsed.timestamp
				: typeof parsed.ts === "number"
					? parsed.ts
					: NaN;
		if (!Number.isFinite(ts) || now - ts > staleMs) return true;
		if (!Number.isInteger(pid) || !isPidAlive(pid)) return true;
		return false;
	} catch {
		// Unparseable content may be a fresh concurrent "wx" write in progress; recover once older than staleMs.
		return now - stat.mtimeMs > staleMs;
	}
}

export function acquireQuotaLock(
	lockPath = LOCK_FILE,
	now = Date.now(),
	staleMs = STALE_LOCK_MS,
): QuotaLock | undefined {
	try {
		fs.mkdirSync(path.dirname(lockPath), { recursive: true });
	} catch {
		return undefined;
	}
	const handle: QuotaLock = {
		lockPath,
		pid: process.pid,
		timestamp: now,
		token: `${process.pid}-${now}-${++lockSeq}-${Math.random().toString(36).slice(2, 10)}`,
	};
	const payload = JSON.stringify({ pid: handle.pid, timestamp: handle.timestamp, token: handle.token });

	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			const fd = fs.openSync(lockPath, "wx", 0o600);
			try {
				fs.writeSync(fd, payload);
			} catch {
				try {
					fs.closeSync(fd);
				} catch {}
				try {
					fs.unlinkSync(lockPath);
				} catch {}
				return undefined;
			}
			fs.closeSync(fd);
			return handle;
		} catch (err) {
			if ((err as NodeJS.ErrnoException)?.code !== "EEXIST") return undefined;
			if (attempt === 0 && isLockStale(lockPath, now, staleMs)) {
				try {
					fs.unlinkSync(lockPath);
				} catch {
					// Another process may have already recovered it.
				}
				continue;
			}
			return undefined;
		}
	}
	return undefined;
}

export function releaseQuotaLock(handle: QuotaLock | undefined): void {
	if (!handle) return;
	try {
		const raw = fs.readFileSync(handle.lockPath, "utf8");
		const parsed = JSON.parse(raw) as { pid?: unknown; token?: unknown };
		if (parsed.pid === handle.pid && parsed.token === handle.token) {
			fs.unlinkSync(handle.lockPath);
		}
	} catch {
		// Lock already removed or replaced.
	}
}

async function defaultRunHcGet(terminalId: string): Promise<string> {
	const { stdout } = await execFileAsync("hc", ["get", terminalId, "--json"], {
		timeout: 5_000,
		maxBuffer: 256 * 1024,
	});
	return stdout;
}

export async function isFleetWorker(
	terminalId = process.env.HC_TERMINAL_ID,
	runHcGet: (id: string) => Promise<string> = defaultRunHcGet,
): Promise<boolean> {
	const id = terminalId?.trim();
	if (!id) return false;
	try {
		const stdout = await runHcGet(id);
		const parsed = JSON.parse(stdout) as { labels?: Record<string, unknown> };
		const mailbox = parsed?.labels?.["chief.mailbox"];
		return typeof mailbox === "string" && mailbox.length > 0;
	} catch {
		// Fail safe so normal Pi sessions still work when `hc` is unavailable or errors.
		return false;
	}
}

export interface AgyBucket {
	remainingFraction: number;
	resetAt?: number;
}

export interface AgySnapshot {
	updatedAt: number;
	fiveHour?: AgyBucket;
	weekly?: AgyBucket;
}

type TimeoutHandle = ReturnType<typeof setTimeout> & { unref?: () => void };

function parseBucket(raw: unknown): AgyBucket | undefined {
	if (!raw || typeof raw !== "object") return undefined;
	const item = raw as Record<string, unknown>;
	const fraction = item.remaining_fraction;
	if (typeof fraction !== "number" || !Number.isFinite(fraction)) return undefined;
	const clamped = Math.min(1, Math.max(0, fraction));
	const resetRaw = item.reset_time;
	const resetMs = typeof resetRaw === "string" ? Date.parse(resetRaw) : NaN;
	return {
		remainingFraction: clamped,
		resetAt: Number.isFinite(resetMs) ? resetMs : undefined,
	};
}

export function parseAgyUsageJson(stdout: string, now = Date.now()): AgySnapshot | undefined {
	const parsed = JSON.parse(stdout) as Record<string, unknown>;
	const command = parsed.command as Record<string, unknown> | undefined;
	const data = command?.data as Record<string, unknown> | undefined;
	const groups = Array.isArray(data?.groups) ? data.groups : [];
	const gemini = groups.find(
		(g): g is Record<string, unknown> =>
			!!g && typeof g === "object" && typeof (g as Record<string, unknown>).name === "string" &&
			((g as Record<string, unknown>).name as string).toLowerCase().includes("gemini"),
	);
	if (!gemini) return undefined;
	const buckets = Array.isArray(gemini.buckets) ? gemini.buckets : [];
	const find = (windowTag: string) =>
		parseBucket(buckets.find((b) => b && typeof b === "object" && (b as Record<string, unknown>).window === windowTag));
	const fiveHour = find("5h");
	const weekly = find("weekly");
	if (!fiveHour && !weekly) return undefined;
	return { updatedAt: now, fiveHour, weekly };
}

function formatRemainingPct(fraction: number): string {
	const pct = Math.min(100, Math.max(0, fraction * 100));
	return `${Math.round(pct)}%`;
}

function formatCountdown(resetAt: number, now: number): string {
	const seconds = Math.max(0, Math.round((resetAt - now) / 1000));
	const days = Math.floor(seconds / SECONDS_PER_DAY);
	const hours = Math.floor((seconds % SECONDS_PER_DAY) / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	if (days > 0) return `${days}d${hours}h`;
	if (hours > 0) return `${hours}h${minutes}m`;
	return `${minutes}m`;
}

function formatBucket(ctx: ExtensionContext, bucket: AgyBucket, now: number): string {
	const pct = bucket.remainingFraction * 100;
	const color = pct <= 0 ? "error" : pct < 20 ? "warning" : "dim";
	const pctText = formatRemainingPct(bucket.remainingFraction);
	// Hide rolling reset timestamp when the bucket is completely untouched (100%).
	const countdown =
		bucket.remainingFraction < 1 && bucket.resetAt !== undefined ? ` ${formatCountdown(bucket.resetAt, now)}` : "";
	return ctx.ui.theme.fg(color, `${pctText}${countdown}`);
}

export function formatAgyStatus(ctx: ExtensionContext, snap: AgySnapshot, now = Date.now()): string | undefined {
	const parts: string[] = [];
	if (snap.fiveHour) parts.push(formatBucket(ctx, snap.fiveHour, now));
	if (snap.weekly) parts.push(formatBucket(ctx, snap.weekly, now));
	if (parts.length === 0) return undefined;
	const label = ctx.ui.theme.fg("accent", "agy");
	const sep = ctx.ui.theme.fg("dim", " · ");
	return `${label} ${parts.join(sep)}`;
}

function readCache(): AgySnapshot | undefined {
	try {
		const raw = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) as AgySnapshot;
		if (typeof raw?.updatedAt !== "number") return undefined;
		return raw;
	} catch {
		return undefined;
	}
}

function writeCache(snap: AgySnapshot): void {
	try {
		fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
		const tmp = `${CACHE_FILE}.${process.pid}.tmp`;
		fs.writeFileSync(tmp, JSON.stringify(snap));
		fs.renameSync(tmp, CACHE_FILE);
	} catch {
		// Cache failure is non-fatal.
	}
}

async function fetchAgySnapshot(): Promise<AgySnapshot | undefined> {
	const { stdout } = await execFileAsync(
		AGY_BIN,
		["--print", "/usage", "--output-format", "json", "--print-timeout", "25s"],
		{ timeout: 30_000, maxBuffer: 1024 * 1024 },
	);
	return parseAgyUsageJson(stdout);
}

export default function agyQuota(pi: ExtensionAPI) {
	let refreshTimer: TimeoutHandle | undefined;
	let tickTimer: TimeoutHandle | undefined;
	let jitterTimer: TimeoutHandle | undefined;
	let cancelJitter: (() => void) | undefined;
	let inFlight: Promise<void> | undefined;
	let currentSnap: AgySnapshot | undefined;
	let activeCtx: ExtensionContext | undefined;
	let skipForWorker = false;
	let sessionGen = 0;

	const stopTimers = () => {
		if (refreshTimer) clearTimeout(refreshTimer);
		if (tickTimer) clearTimeout(tickTimer);
		if (jitterTimer) clearTimeout(jitterTimer);
		refreshTimer = undefined;
		tickTimer = undefined;
		jitterTimer = undefined;
		cancelJitter?.();
		cancelJitter = undefined;
	};

	const render = () => {
		const ctx = activeCtx;
		if (skipForWorker || !ctx?.hasUI || !currentSnap) return;
		try {
			ctx.ui.setStatus(STATUS_KEY, formatAgyStatus(ctx, currentSnap));
		} catch {
			// Context may have become stale during shutdown.
			stopTimers();
		}
	};

	const scheduleTick = () => {
		if (tickTimer) clearTimeout(tickTimer);
		tickTimer = setTimeout(() => {
			render();
			scheduleTick();
		}, COUNTDOWN_TICK_MS) as TimeoutHandle;
		tickTimer.unref?.();
	};

	const scheduleRefresh = (delayMs: number) => {
		if (refreshTimer) clearTimeout(refreshTimer);
		refreshTimer = setTimeout(() => {
			void refresh(false);
		}, delayMs) as TimeoutHandle;
		refreshTimer.unref?.();
	};

	const waitJitter = (gen: number): Promise<boolean> => {
		const delayMs = Math.floor(Math.random() * MAX_JITTER_MS);
		if (delayMs <= 0) {
			return Promise.resolve(gen === sessionGen && !skipForWorker && Boolean(activeCtx?.hasUI));
		}
		return new Promise((resolve) => {
			if (jitterTimer) clearTimeout(jitterTimer);
			cancelJitter?.();
			let settled = false;
			const finish = (ok: boolean) => {
				if (settled) return;
				settled = true;
				jitterTimer = undefined;
				cancelJitter = undefined;
				resolve(ok);
			};
			cancelJitter = () => finish(false);
			jitterTimer = setTimeout(() => {
				finish(gen === sessionGen && !skipForWorker && Boolean(activeCtx?.hasUI));
			}, delayMs) as TimeoutHandle;
			jitterTimer.unref?.();
		});
	};

	const refresh = async (force: boolean) => {
		if (skipForWorker || !activeCtx?.hasUI) return;
		const gen = sessionGen;
		const cached = readCache();
		if (cached) {
			currentSnap = cached;
			render();
			const age = Date.now() - cached.updatedAt;
			if (!force && age < REFRESH_MS) {
				scheduleRefresh(Math.max(10_000, REFRESH_MS - age));
				return;
			}
		}
		if (inFlight) return inFlight;
		const job = (async () => {
			let nextDelay = REFRESH_MS;
			let lock: QuotaLock | undefined;
			try {
				if (!force && cached) {
					// Random 0-15s jitter before polling when cache expires to prevent thundering herds.
					const alive = await waitJitter(gen);
					if (!alive) return;
					const rechecked = readCache();
					if (rechecked) {
						currentSnap = rechecked;
						render();
						const age = Date.now() - rechecked.updatedAt;
						if (age < REFRESH_MS) {
							nextDelay = Math.max(10_000, REFRESH_MS - age);
							return;
						}
					}
				}
				lock = acquireQuotaLock();
				if (!lock) {
					// Another Pi session holds the poll lock; re-check the cache shortly instead of spawning `agy`.
					nextDelay = LOCK_BUSY_RETRY_MS + Math.floor(Math.random() * 5_000);
					return;
				}
				const afterLock = readCache();
				if (!force && afterLock && Date.now() - afterLock.updatedAt < REFRESH_MS) {
					currentSnap = afterLock;
					render();
					const age = Date.now() - afterLock.updatedAt;
					nextDelay = Math.max(10_000, REFRESH_MS - age);
					return;
				}
				const fresh = await fetchAgySnapshot();
				if (fresh) {
					writeCache(fresh);
					if (gen === sessionGen && !skipForWorker && activeCtx?.hasUI) {
						currentSnap = fresh;
						render();
					}
				}
			} catch {
				// Keep the last known snapshot on transient failure.
			} finally {
				releaseQuotaLock(lock);
				inFlight = undefined;
				if (gen === sessionGen && !skipForWorker && activeCtx?.hasUI) {
					scheduleRefresh(nextDelay);
				}
			}
		})();
		inFlight = job;
		return job;
	};

	pi.on("session_start", async (_event, ctx) => {
		const gen = ++sessionGen;
		stopTimers();
		activeCtx = undefined;
		skipForWorker = false;
		if (!ctx.hasUI) return;
		if (await isFleetWorker()) {
			if (gen !== sessionGen) return;
			skipForWorker = true;
			try {
				ctx.ui.setStatus(STATUS_KEY, undefined);
			} catch {}
			return;
		}
		if (gen !== sessionGen) return;
		activeCtx = ctx;
		const cached = readCache();
		if (cached) {
			currentSnap = cached;
			render();
		}
		scheduleTick();
		void refresh(false);
	});

	pi.on("agent_settled", () => {
		if (skipForWorker || !activeCtx?.hasUI) return;
		const cached = readCache();
		if (!cached || Date.now() - cached.updatedAt >= REFRESH_MS) {
			void refresh(false);
		}
	});

	pi.on("session_shutdown", (_event, ctx) => {
		sessionGen++;
		stopTimers();
		activeCtx = undefined;
		skipForWorker = false;
		try {
			ctx.ui.setStatus(STATUS_KEY, undefined);
		} catch {}
	});
}
