import { QuotaLimits, WeeklyPace, quotaLimits } from "./limits";
import { formatPercent } from "./percent";
import { UsageBucket, UsageQuota, isQuotaError } from "./types";

export function formatUtilization(u: UsageBucket): string {
  return formatPercent(u.utilization);
}

export { formatPercent };

export function formatRelativeReset(
  epochSeconds: number | null,
  nowMs = Date.now(),
): string {
  if (epochSeconds === null) return "—";
  const diffMs = epochSeconds * 1000 - nowMs;
  if (diffMs <= 0) return "now";
  const mins = Math.round(diffMs / 60_000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Local wall-clock weekday + time, e.g. "Wed 18:00" — the weekly reset is a
// fixed point in the week, easier to plan around than "in 5d 2h".
export function formatWeekdayTime(epochSeconds: number): string {
  const d = new Date(epochSeconds * 1000);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${WEEKDAYS[d.getDay()]} ${hh}:${mm}`;
}

export function formatSpend(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

// The pace in words: what the week ends at, or when it runs out.
export function formatPace(pace: WeeklyPace): string {
  if (pace.status === "early" || pace.projected === null)
    return "Too early to project";
  if (pace.status === "ahead" && pace.runsOutAt !== null)
    return `Ahead of pace — out ~${formatWeekdayTime(pace.runsOutAt)}`;
  const label = pace.status === "tight" ? "Tight" : "On track";
  return `${label} — ~${Math.round(pace.projected)}% at reset`;
}

// Menu-bar title: the bare weekly percent (the ring icon beside it is the
// weekly too). The 5h session is appended, labelled, only when it is the one
// about to bite.
export const SESSION_TITLE_THRESHOLD = 80;

export function menuBarTitle(quota: UsageQuota): string {
  if (isQuotaError(quota)) return "Claude: error";
  const { weekly, session } = quotaLimits(quota);
  const title = formatPercent(weekly.percent);
  return (session.percent ?? 0) >= SESSION_TITLE_THRESHOLD
    ? `${title} · 5h ${formatPercent(session.percent)}`
    : title;
}

// Legacy single-account title: the menu-bar title flags only what it shows —
// the quota. A failed spend fetch is a dropdown line, not "(offline)" here.
export function menuBarTitleWithFreshness(
  quota: UsageQuota,
  stale: boolean,
): string {
  return `${menuBarTitle(quota)}${stale ? " (stale)" : ""}`;
}

// Legacy single-account hub tile status (≤ ~18 characters): weekly first.
export function usageTileStatus(limits: QuotaLimits): string {
  return `7d ${formatPercent(limits.weekly.percent)} · 5h ${formatPercent(limits.session.percent)}`;
}

// fetched_at is 0 when no account has ever been sampled. An age or a clock
// read from that 0 is a lie: tens of millions of minutes, or a 1970 date.
export const NO_QUOTA_SAMPLE = "No quota sample yet";

export function hasQuotaSample(fetchedAtSec: number): boolean {
  return fetchedAtSec > 0;
}

// The menu bar's "Updated" item: the clock of the last fetch, or no sample yet.
export function updatedItemTitle(
  fetchedAtSec: number,
  clockOf: (epochSeconds: number) => string,
  stale: boolean,
): string {
  if (!hasQuotaSample(fetchedAtSec)) return NO_QUOTA_SAMPLE;
  return `Updated ${clockOf(fetchedAtSec)}${stale ? " (stale)" : ""}`;
}

export function fetchedAgeMinutes(
  fetchedAtSec: number,
  nowMs: number,
): number | null {
  if (!hasQuotaSample(fetchedAtSec)) return null;
  return Math.round((nowMs / 1000 - fetchedAtSec) / 60);
}

// One short dropdown line for a failed argo spend fetch, saying why.
export function spendErrorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/timed out/i.test(message)) return `Spend unavailable — argo ${message}`;
  if (/^401|^403/.test(message))
    return "Spend unavailable — argo rejected the token";
  if (/resolve|network|offline|connection/i.test(message))
    return "Spend unavailable — argo not reachable";
  return `Spend unavailable — ${message.slice(0, 60)}`;
}
