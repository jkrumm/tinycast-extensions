// Pure: Argo's `/agents/overview` quota payload → the accounts the views show,
// and the compact menu-bar title for several of them. No @raycast/api.

import { AccountFreshness, AccountQuota, UsageQuotaOk } from "./types";

// Per account, as pushed by agent-gateway (percent numbers, epoch seconds,
// null when unknown, updated_at epoch ms).
interface RawAccount {
  five_hour_pct?: number | null;
  seven_day_pct?: number | null;
  five_hour_resets_at?: number | null;
  seven_day_resets_at?: number | null;
  auth_ok?: boolean | null;
  exhausted_until?: number | null;
  enabled?: boolean | null;
  plan?: string | null;
  updated_at?: number | null;
  freshness?: string | null;
}

// Argo's snapshot envelope: the agent-gateway `/api/overview` payload sits
// under `latest.snapshot`; `receivedAt` is ISO and lives on `latest`.
export interface OverviewResponse {
  latest: {
    id?: number | string;
    machine?: string;
    generatedAt?: number | string | null;
    receivedAt?: number | string | null;
    snapshot?: {
      quota?: {
        accounts?: Record<string, RawAccount>;
        picks?: unknown; // {lane: {picked, reason, stale}} — usage/routing.ts parseArgoPicks
      };
    } | null;
  } | null;
}

export const STALE_HINT_SECONDS = 15 * 60;

export const PRIMARY_ACCOUNT = "iu";

function toMs(value: number | string | null | undefined): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

// Tolerate seconds or milliseconds for a timestamp field.
export function toSeconds(value: number | null | undefined): number | null {
  if (typeof value !== "number") return null;
  return value > 1e11 ? value / 1000 : value;
}

const FRESHNESS: readonly AccountFreshness[] = [
  "fresh",
  "aging",
  "stale",
  "none",
];

// claude-account's `freshness` (or agent-gateway's copy of it); absent or unknown is `none`.
export function parseFreshness(value: unknown): AccountFreshness {
  return FRESHNESS.find((f) => f === value) ?? "none";
}

const WORST_FIRST: AccountFreshness[] = ["none", "stale", "aging", "fresh"];

// agent-gateway copies its verdict into the push, so a stalled push keeps the
// last "fresh" while receivedAt ages: the sample's age is judged again here and
// the worse of the two wins. A payload from before the verdict is judged by age.
function argoFreshness(
  verdict: string | null | undefined,
  updatedAt: number,
  nowSeconds: number,
): AccountFreshness {
  const byAge = freshnessOfAge(updatedAt > 0 ? nowSeconds - updatedAt : null);
  if (verdict == null) return byAge;
  const judged = parseFreshness(verdict);
  return WORST_FIRST.indexOf(judged) <= WORST_FIRST.indexOf(byAge)
    ? judged
    : byAge;
}

// The contract's rule on an age (fresh ≤ 10 min, aging ≤ 30 min, stale beyond),
// for the one source with no verdict of its own: the legacy single-account file,
// which carries only its fetch time.
export function freshnessOfAge(ageSeconds: number | null): AccountFreshness {
  if (ageSeconds === null || !Number.isFinite(ageSeconds)) return "none";
  if (ageSeconds <= 600) return "fresh";
  return ageSeconds <= 1800 ? "aging" : "stale";
}

function freshness(...times: (number | null)[]): number {
  const known = times.filter((t): t is number => t !== null);
  return known.length > 0 ? Math.min(...known) : 0;
}

// Enabled accounts only, "iu" first. Null when the payload has no quota yet or
// nothing is enabled — the caller falls back to the local file.
export function accountsFromOverview(
  overview: OverviewResponse | null | undefined,
  nowSeconds = Date.now() / 1000,
): AccountQuota[] | null {
  const raw = overview?.latest?.snapshot?.quota?.accounts;
  if (!raw) return null;
  const receivedMs = toMs(overview?.latest?.receivedAt);

  const accounts = Object.entries(raw)
    .filter(([, a]) => a && a.enabled !== false)
    .map(([id, a]): AccountQuota => {
      const own = toSeconds(a.updated_at);
      const received = receivedMs === null ? null : receivedMs / 1000;
      const exhaustedUntil = toSeconds(a.exhausted_until);
      // Oldest known timestamp; unknown on both sides counts as infinitely old.
      const updated = freshness(own, received);
      return {
        id,
        plan: a.plan ?? null,
        fiveHourPct: a.five_hour_pct ?? null,
        sevenDayPct: a.seven_day_pct ?? null,
        fiveHourResetsAt: toSeconds(a.five_hour_resets_at),
        sevenDayResetsAt: toSeconds(a.seven_day_resets_at),
        authOk: a.auth_ok !== false,
        exhaustedUntil:
          exhaustedUntil !== null && exhaustedUntil > nowSeconds
            ? exhaustedUntil
            : null,
        updatedAt: updated,
        freshness: argoFreshness(a.freshness, updated, nowSeconds),
      };
    })
    .sort(
      (a, b) =>
        Number(b.id === PRIMARY_ACCOUNT) - Number(a.id === PRIMARY_ACCOUNT) ||
        a.id.localeCompare(b.id),
    );
  return accounts.length > 0 ? accounts : null;
}

// The single-account shape the views and the hub already read.
// `local` (the statusline's file, read only) lends the model caps and extra
// usage Argo does not carry.
export function primaryQuota(
  accounts: AccountQuota[],
  local?: UsageQuotaOk | null,
): UsageQuotaOk {
  const p = accounts[0];
  return {
    ...(local?.limits ? { limits: local.limits } : {}),
    ...(local?.seven_day_sonnet
      ? { seven_day_sonnet: local.seven_day_sonnet }
      : {}),
    ...(local?.extra_usage !== undefined
      ? { extra_usage: local.extra_usage }
      : {}),
    accounts,
    five_hour: {
      utilization: p.fiveHourPct,
      resets_at_epoch: p.fiveHourResetsAt,
    },
    seven_day: {
      utilization: p.sevenDayPct,
      resets_at_epoch: p.sevenDayResetsAt,
    },
    // The newest sample bounds how fresh the reading is; a lagging account is
    // flagged per account (accountFlags "stale"), not for the whole view.
    fetched_at: Math.max(...accounts.map((a) => a.updatedAt)),
  };
}

export type AccountFlag = "auth" | "exhausted" | "stale";

export function accountFlags(
  account: AccountQuota,
  nowSeconds = Date.now() / 1000,
): AccountFlag[] {
  const flags: AccountFlag[] = [];
  if (!account.authOk) flags.push("auth");
  if (account.exhaustedUntil !== null && account.exhaustedUntil > nowSeconds)
    flags.push("exhausted");
  if (account.freshness === "stale" || account.freshness === "none")
    flags.push("stale");
  return flags;
}
