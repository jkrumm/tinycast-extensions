import { QuotaLimits } from "./limits";
import { formatPercent } from "./percent";
import { UsageBucket } from "./types";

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

export function fetchedAgeMinutes(
  fetchedAtSec: number,
  nowMs: number,
): number | null {
  if (!hasQuotaSample(fetchedAtSec)) return null;
  return Math.round((nowMs / 1000 - fetchedAtSec) / 60);
}
