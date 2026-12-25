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
const AGY_BIN = process.env.AGY_BIN || "/home/raja/.local/bin/agy";
const CACHE_FILE = path.join(getAgentDir(), "tmp", "agy-quota.json");
const SECONDS_PER_DAY = 86_400;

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
	let inFlight: Promise<void> | undefined;
	let currentSnap: AgySnapshot | undefined;
	let activeCtx: ExtensionContext | undefined;

	const stopTimers = () => {
		if (refreshTimer) clearTimeout(refreshTimer);
		if (tickTimer) clearTimeout(tickTimer);
		refreshTimer = undefined;
		tickTimer = undefined;
	};

	const render = () => {
		const ctx = activeCtx;
		if (!ctx?.hasUI || !currentSnap) return;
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

	const refresh = async (force: boolean) => {
		if (!activeCtx?.hasUI) return;
		const cached = readCache();
		if (cached) {
			currentSnap = cached;
			render();
			if (!force && Date.now() - cached.updatedAt < REFRESH_MS) {
				scheduleRefresh(Math.max(10_000, REFRESH_MS - (Date.now() - cached.updatedAt)));
				return;
			}
		}
		if (inFlight) return inFlight;
		const job = (async () => {
			try {
				const fresh = await fetchAgySnapshot();
				if (fresh) {
					currentSnap = fresh;
					writeCache(fresh);
					render();
				}
			} catch {
				// Keep the last known snapshot on transient failure.
			} finally {
				inFlight = undefined;
				if (activeCtx?.hasUI) scheduleRefresh(REFRESH_MS);
			}
		})();
		inFlight = job;
		return job;
	};

	pi.on("session_start", (_event, ctx) => {
		stopTimers();
		if (!ctx.hasUI) return;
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
		if (!activeCtx?.hasUI) return;
		const cached = readCache();
		if (!cached || Date.now() - cached.updatedAt >= REFRESH_MS) {
			void refresh(false);
		}
	});

	pi.on("session_shutdown", (_event, ctx) => {
		stopTimers();
		activeCtx = undefined;
		try {
			ctx.ui.setStatus(STATUS_KEY, undefined);
		} catch {}
	});
}
