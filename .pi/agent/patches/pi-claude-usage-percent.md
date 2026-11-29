Local patch: text-only footer showing remaining % + reset countdown for BOTH windows, no bar.
  claude 90% 3.3h · 98% 1.1d   (5h window first, then weekly)
Each segment is dim normally, yellow (warning) under 20% left, red (error) at 0%.

File: npm/node_modules/@llblab/pi-claude-usage/lib/status-format.ts

1) formatClaudeUsageStatusline(): replace everything after the
   `if (!report.primary || !report.secondary) return ...;` line with:

  const label = ctx.ui.theme.fg("accent", STATUS_LABEL_TEXT);
  const sep = ctx.ui.theme.fg("dim", " · ");
  return `${label} ${formatWindowSegment(ctx, report.primary)}${sep}${formatWindowSegment(ctx, report.secondary)}`;
}

function formatWindowSegment(
  ctx: ExtensionContext,
  window: NormalizedRateLimitWindow,
  now = Date.now(),
): string {
  const left = Math.round(remainingPercent(window));
  const countdown = window.resetAt ? ` ${formatResetCountdown(window.resetAt, now)}` : "";
  const color = left <= 0 ? "error" : left < 20 ? "warning" : "dim";
  return ctx.ui.theme.fg(color, `${left}%${countdown}`);
}

2) nextResetCountdownDelayMs(): always tick the 5h countdown. Change
     if (report.secondary && isQuotaWindowExhausted(report.primary)) {
   to
     if (report.secondary) {

Re-apply after `pi update` / reinstall of @llblab/pi-claude-usage.
