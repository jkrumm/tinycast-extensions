import { argoFetch } from "../lib/argo";
import { loadLocalRouting } from "./local";
import { LanePick, mergeAccounts, parseArgoPicks } from "./routing";
import {
  OverviewResponse,
  accountsFromOverview,
  primaryQuota,
} from "./accounts";
import { AccountQuota, UsageQuota, UsageQuotaOk } from "./types";

const ARGO_TIMEOUT_MS = 5_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`timed out after ${ms / 1000}s`)),
      ms,
    );
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

// Argo's side: agent-gateway's overview, pushed to Argo (agent-gateway itself
// is loopback-only) — the MINI's view. Null on any failure or while the payload
// has no `quota` yet.
async function getArgoAccounts(): Promise<{
  accounts: AccountQuota[];
  picks: LanePick[] | null;
} | null> {
  try {
    const overview = await withTimeout(
      argoFetch<OverviewResponse>("/agents/overview"),
      ARGO_TIMEOUT_MS,
    );
    const accounts = accountsFromOverview(overview);
    return accounts
      ? {
          accounts,
          picks: parseArgoPicks(overview.latest?.snapshot?.quota?.picks),
        }
      : null;
  } catch {
    return null;
  }
}

// Both machines' accounts plus this Mac's lane picks. An Argo reading with no
// account still fresh or aging (the push stopped) is dropped; the local
// picker's cache is then the only source. Null when neither side answered —
// the caller shows the no-data error.
async function getRoutingQuota(): Promise<UsageQuota | null> {
  const [argoResult, localResult] = await Promise.all([
    getArgoAccounts(),
    loadLocalRouting().catch(() => null),
  ]);
  const argoFresh = argoResult?.accounts.some(
    (a: AccountQuota) => a.freshness === "fresh" || a.freshness === "aging",
  )
    ? argoResult
    : null;
  const argo = argoFresh?.accounts ?? null;
  const local = localResult?.accounts ?? null;
  if (!argo && !local) return null;

  const accounts = mergeAccounts(argo, local);
  return {
    ...primaryQuota(accounts),
    routing: {
      argo,
      local,
      picks: localResult?.picks ?? null,
      argoPicks: argoFresh?.picks ?? null,
    },
  };
}

function noQuotaData(): UsageQuota {
  return {
    error:
      "No Claude quota data — run `claude` once on this Mac to log in, then refresh.",
    fetched_at: 0,
  };
}

export async function getQuota(): Promise<UsageQuota> {
  return (await getRoutingQuota()) ?? noQuotaData();
}

// The newest sample decides: the quota reads stale only when every account's
// sample is stale or missing. One fresh or aging account keeps it current.
export function isStaleHint(quota: UsageQuotaOk): boolean {
  const accounts = quota.accounts ?? [];
  return (
    accounts.length > 0 &&
    accounts.every((a) => a.freshness === "stale" || a.freshness === "none")
  );
}
