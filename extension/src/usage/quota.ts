import { argoFetch } from "../lib/argo";
import { loadLocalRouting } from "./local";
import { LanePick, mergeAccounts, parseArgoPicks } from "./routing";
import {
  OverviewResponse,
  STALE_HINT_SECONDS,
  accountsFromOverview,
  primaryQuota,
} from "./accounts";

export { STALE_HINT_SECONDS };
import { AccountQuota, UsageQuota } from "./types";

const ARGO_TIMEOUT_MS = 5_000;
// An Argo reading whose newest account is older than this is as good as a
// failed fetch (the push stopped) — the local picker is then the source.
const ARGO_MAX_AGE_SECONDS = 30 * 60;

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

// Both machines' accounts plus this Mac's lane picks. An Argo reading whose
// newest account is older than ARGO_MAX_AGE_SECONDS (the push stopped) is
// dropped; the local picker's cache is then the only source. Null when
// neither side answered — the caller shows the no-data error.
async function getRoutingQuota(): Promise<UsageQuota | null> {
  const [argoResult, localResult] = await Promise.all([
    getArgoAccounts(),
    loadLocalRouting().catch(() => null),
  ]);
  const nowSeconds = Date.now() / 1000;
  const argoFresh =
    argoResult &&
    nowSeconds - Math.max(...argoResult.accounts.map((a) => a.updatedAt)) <=
      ARGO_MAX_AGE_SECONDS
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

export function isStaleHint(fetchedAt: number): boolean {
  const now = Date.now() / 1000;
  return now - fetchedAt > STALE_HINT_SECONDS;
}
