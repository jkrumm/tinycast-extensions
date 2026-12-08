import type { RoutingView } from "./routing";

// Shape of the single-account quota view (primaryQuota in usage/accounts.ts).
export interface UsageBucket {
  utilization: number | null; // 0-100
  resets_at_epoch: number | null; // unix seconds
}

// claude-account's one staleness verdict for a sample (`usage --json` `freshness`,
// the same word Argo's pushed copy carries). `none`: no sample at all.
export type AccountFreshness = "fresh" | "aging" | "stale" | "none";

// One Claude Max account as the views show it — mapped from Argo's
// `quota.accounts` entry (usage/accounts.ts) or from the claude-account picker (usage/local.ts).
export interface AccountQuota {
  id: string; // one of N configured accounts (e.g. "iu", "me", "me2")
  plan: string | null;
  fiveHourPct: number | null; // 0-100
  sevenDayPct: number | null; // 0-100
  fiveHourResetsAt: number | null; // unix seconds
  sevenDayResetsAt: number | null; // unix seconds
  authOk: boolean;
  exhaustedUntil: number | null; // unix seconds, only while in the future
  updatedAt: number; // unix seconds, the newest sample; 0 = no sample
  freshness: AccountFreshness;
}

export interface UsageQuotaOk {
  // Per-machine accounts and this Mac's lane picks (usage/routing.ts); `accounts`
  // below is their merge.
  routing?: RoutingView;
  // Every enabled account, primary first. The top-level buckets below are the
  // primary account's, so single-account code keeps working.
  accounts?: AccountQuota[];
  five_hour: UsageBucket;
  seven_day: UsageBucket;
  fetched_at: number;
}

export interface UsageQuotaError {
  error: string;
  fetched_at: 0;
}

export type UsageQuota = UsageQuotaOk | UsageQuotaError;

// Two or more accounts to show: the one place the length check lives.
export function hasMultipleAccounts(
  q: UsageQuota,
): q is UsageQuotaOk & { accounts: AccountQuota[] } {
  return !isQuotaError(q) && (q.accounts?.length ?? 0) > 1;
}

export function isQuotaError(q: UsageQuota): q is UsageQuotaError {
  return "error" in q;
}

// argo /usage/timeseries response
export interface TimeseriesBucket {
  bucket: string; // "YYYY-MM-DD" (UTC day)
  groups: Record<string, number | null>;
}

export interface TimeseriesResponse {
  buckets: TimeseriesBucket[];
  groupKeys: string[];
}

// argo /usage/summary response
export interface UsageSummarySource {
  source: string;
  count: number;
}

export interface UsageSummaryResponse {
  total: number;
  bySource: UsageSummarySource[];
  maxTs: number;
}

// One bucket's total spend, for the 7-day sparkline.
export interface DailyTotal {
  bucket: string; // "YYYY-MM-DD" (UTC day)
  total: number;
}

// Today + 7d spend, aggregated from TimeseriesResponse (30 days).
export interface SpendAggregate {
  today: Record<string, number>;
  todayTotal: number;
  sevenDayTotal: number;
  dailyTotals: DailyTotal[]; // every bucket, oldest first
}
