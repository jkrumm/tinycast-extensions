import { describe, it, expect, vi, beforeEach } from "vitest";

const argoFetchMock = vi.fn();
vi.mock("../lib/argo", () => ({
  argoFetch: (...args: unknown[]) =>
    (argoFetchMock as (...a: unknown[]) => unknown)(...args),
}));

const loadLocalRoutingMock = vi.fn();
vi.mock("./local", () => ({
  loadLocalRouting: (...args: unknown[]) =>
    (loadLocalRoutingMock as (...a: unknown[]) => unknown)(...args),
}));

import { getQuota, isStaleHint } from "./quota";
import type { AccountFreshness, AccountQuota, UsageQuotaOk } from "./types";

describe("isStaleHint", () => {
  const account = (id: string, freshness: AccountFreshness): AccountQuota => ({
    id,
    plan: "max5x",
    fiveHourPct: 3,
    sevenDayPct: 40,
    fiveHourResetsAt: null,
    sevenDayResetsAt: null,
    authOk: true,
    exhaustedUntil: null,
    updatedAt: 0,
    freshness,
  });
  const quotaWith = (...freshness: AccountFreshness[]): UsageQuotaOk =>
    ({
      accounts: freshness.map((f, i) => account(`a${i}`, f)),
    }) as UsageQuotaOk;

  it("is true when every account is stale or has no sample", () => {
    expect(isStaleHint(quotaWith("stale", "none"))).toBe(true);
  });

  it("is false while one account is aging", () => {
    expect(isStaleHint(quotaWith("aging", "stale"))).toBe(false);
  });

  it("is false while one account is fresh", () => {
    expect(isStaleHint(quotaWith("fresh", "stale"))).toBe(false);
  });

  it("is false without any account", () => {
    expect(isStaleHint(quotaWith())).toBe(false);
  });
});

describe("getQuota via argo", () => {
  const nowMs = () => Date.now();
  const overview = (accounts: Record<string, unknown>, picks?: unknown) => ({
    latest: {
      id: 1,
      machine: "mini",
      generatedAt: new Date(nowMs()).toISOString(),
      receivedAt: new Date(nowMs()).toISOString(),
      snapshot: { quota: { accounts, ...(picks ? { picks } : {}) } },
    },
  });
  const acct = (extra: Record<string, unknown> = {}) => ({
    five_hour_pct: 8,
    seven_day_pct: 88,
    five_hour_resets_at: Date.now() / 1000 + 3600,
    seven_day_resets_at: Date.now() / 1000 + 86400,
    auth_ok: true,
    enabled: true,
    plan: "max20x",
    updated_at: nowMs(),
    ...extra,
  });

  beforeEach(() => {
    argoFetchMock.mockReset();
    loadLocalRoutingMock.mockReset();
    loadLocalRoutingMock.mockResolvedValue(null);
  });

  it("uses argo accounts", async () => {
    argoFetchMock.mockResolvedValue(
      overview({ me: acct({ five_hour_pct: 3 }), iu: acct() }),
    );
    const q = await getQuota();
    expect("error" in q).toBe(false);
    if ("error" in q) return;
    expect(q.accounts?.map((a) => a.id)).toEqual(["iu", "me"]);
    expect(q.five_hour.utilization).toBe(8);
  });

  it("treats an argo payload with only stale accounts as failed, without the picker", async () => {
    const old = Date.now() - 2 * 3600_000;
    argoFetchMock.mockResolvedValue({
      latest: {
        receivedAt: new Date(old).toISOString(),
        snapshot: {
          quota: {
            accounts: { iu: acct({ updated_at: old, freshness: "stale" }) },
          },
        },
      },
    });
    const q = await getQuota();
    expect("error" in q).toBe(true);
    expect(q.fetched_at).toBe(0);
  });

  it("keeps an argo payload while one account is aging", async () => {
    argoFetchMock.mockResolvedValue(
      overview({
        iu: acct({ updated_at: Date.now() - 20 * 60_000, freshness: "aging" }),
        me: acct({
          updated_at: Date.now() - 2 * 3600_000,
          freshness: "stale",
        }),
      }),
    );
    const q = await getQuota();
    expect("error" in q).toBe(false);
    if ("error" in q) return;
    expect(q.accounts?.map((a) => a.id)).toEqual(["iu", "me"]);
  });

  it("returns the no-data error with fetched_at 0 when argo and the local picker are both down", async () => {
    argoFetchMock.mockRejectedValue(new Error("502"));
    loadLocalRoutingMock.mockResolvedValue(null);
    const q = await getQuota();
    expect(q).toEqual({ error: expect.any(String), fetched_at: 0 });
  });

  it("treats a failing local picker as no data when argo is also down", async () => {
    argoFetchMock.mockRejectedValue(new Error("502"));
    loadLocalRoutingMock.mockRejectedValue(new Error("claude-account missing"));
    const q = await getQuota();
    expect(q).toEqual({ error: expect.any(String), fetched_at: 0 });
  });

  it("merges this Mac's picker view with argo's and exposes both", async () => {
    argoFetchMock.mockResolvedValue(
      overview({ iu: acct(), me: acct({ seven_day_pct: 8 }) }),
    );
    const nowS = Date.now() / 1000;
    const base = {
      plan: null,
      fiveHourResetsAt: null,
      sevenDayResetsAt: null,
      exhaustedUntil: null,
      updatedAt: nowS,
    };
    loadLocalRoutingMock.mockResolvedValue({
      accounts: [
        { ...base, id: "iu", fiveHourPct: 2, sevenDayPct: 89, authOk: true },
        {
          ...base,
          id: "me",
          fiveHourPct: null,
          sevenDayPct: null,
          authOk: false,
        },
      ],
      picks: [{ lane: "wave", picked: "iu", reason: "spill" }],
    });
    const q = await getQuota();
    if ("error" in q) throw new Error("unexpected error");
    const me = q.accounts?.find((a) => a.id === "me");
    expect(me?.sevenDayPct).toBe(8); // argo's numbers
    expect(me?.authOk).toBe(false); // this Mac's auth
    expect(q.routing?.picks).toHaveLength(1);
    expect(q.routing?.argo).toHaveLength(2);
  });

  it("carries the mini's picks, and null when the field is absent", async () => {
    argoFetchMock.mockResolvedValue(
      overview(
        { iu: acct() },
        { wave: { picked: "iu", reason: "home", stale: false } },
      ),
    );
    const q = await getQuota();
    if ("error" in q) throw new Error("unexpected error");
    expect(q.routing?.argoPicks).toEqual([
      { lane: "wave", picked: "iu", reason: "home", stale: false },
    ]);

    argoFetchMock.mockResolvedValue(overview({ iu: acct() }));
    const old = await getQuota();
    if ("error" in old) throw new Error("unexpected error");
    expect(old.routing?.argoPicks).toBeNull();
  });

  it("works from the local picker alone when argo is down", async () => {
    argoFetchMock.mockRejectedValue(new Error("502"));
    const nowS = Date.now() / 1000;
    loadLocalRoutingMock.mockResolvedValue({
      accounts: [
        {
          id: "iu",
          plan: null,
          fiveHourPct: 2,
          sevenDayPct: 89,
          fiveHourResetsAt: null,
          sevenDayResetsAt: null,
          authOk: true,
          exhaustedUntil: null,
          updatedAt: nowS,
        },
      ],
      picks: null,
    });
    const q = await getQuota();
    if ("error" in q) throw new Error("unexpected error");
    expect(q.accounts?.map((a) => a.id)).toEqual(["iu"]);
    expect(q.routing?.argo).toBeNull();
  });
});
