import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import React from "react";
import { act } from "react";
import { Action, Detail } from "@raycast/api";
import {
  renderCommand,
  waitFor,
  assertNoBadSubstrings,
  imageSvg,
} from "./render";
import { UsageQuota, UsageQuotaOk, TimeseriesResponse } from "../usage/types";

// Health ssh-es to the peer and the budget reads this host's file: a test
// reaches neither, and the spy holds that.
const execFileSpy = vi.hoisted(() => vi.fn());
vi.mock("child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("child_process")>();
  execFileSpy.mockImplementation(actual.execFile);
  return { ...actual, execFile: execFileSpy };
});

const getQuotaMock = vi.fn<() => Promise<UsageQuota>>();
const getTimeseriesMock = vi.fn<() => Promise<TimeseriesResponse>>();
const isStaleHintMock = vi.fn<(q: UsageQuotaOk) => boolean>(() => false);

vi.mock("../usage/quota", () => ({
  getQuota: () => getQuotaMock(),
  isStaleHint: (q: UsageQuotaOk) => isStaleHintMock(q),
}));
vi.mock("../usage/spend", async () => {
  const actual =
    await vi.importActual<typeof import("../usage/spend")>("../usage/spend");
  return { ...actual, getTimeseries: () => getTimeseriesMock() };
});

vi.mock("../usage/health-local", () => ({
  loadHealth: () => Promise.resolve(null),
  launchRelogin: () => false,
}));
vi.mock("../usage/iu-budget", async () => {
  const actual =
    await vi.importActual<typeof import("../usage/iu-budget")>(
      "../usage/iu-budget",
    );
  return {
    ...actual,
    loadIuBudget: () => Promise.resolve({ kind: "missing" }),
  };
});

import ClaudeUsage from "../claude-usage";

const okQuota: UsageQuota = {
  five_hour: { utilization: 42, resets_at_epoch: Date.now() / 1000 + 3600 },
  seven_day: { utilization: 68, resets_at_epoch: Date.now() / 1000 + 86400 },
  fetched_at: Date.now() / 1000,
};

const timeseries: TimeseriesResponse = {
  buckets: [
    { bucket: "2026-09-27", groups: { "claude-code": 4.2, codex: 1.1 } },
    { bucket: "2026-09-28", groups: { "claude-code": 3.8, codex: 0.9 } },
    { bucket: "2026-09-29", groups: { "claude-code": 5.1, codex: 1.4 } },
  ],
  groupKeys: ["claude-code", "codex"],
};

describe("claude-usage command", () => {
  afterAll(() => {
    expect(execFileSpy).toHaveBeenCalledTimes(0);
  });

  beforeEach(() => {
    isStaleHintMock.mockReturnValue(false);
    getQuotaMock.mockReset();
    getTimeseriesMock.mockReset();
  });

  it("renders quota + spend together without crashing", async () => {
    getQuotaMock.mockResolvedValue(okQuota);
    getTimeseriesMock.mockResolvedValue(timeseries);

    const renderer = await renderCommand(<ClaudeUsage />);
    await waitFor(
      () => renderer.root.findByType(Detail).props.isLoading === false,
    );
    const markdown = renderer.root.findByType(Detail).props.markdown as string;
    expect(markdown).toContain("Claude Usage");
    const panel = imageSvg(markdown, "Quota");
    expect(panel.indexOf("WEEKLY")).toBeLessThan(panel.indexOf("5H SESSION"));
    expect(panel).toContain(">68<"); // the weekly, first
    const metrics = imageSvg(markdown, "Pace and spend");
    expect(metrics).toContain(">TODAY<");
    expect(metrics).toContain(">$6.50<"); // today's bucket of the fixture
    expect(metrics).toContain(">THIS WEEK<");
    expect(markdown).toContain("## Last 3 days · $16.50");
    assertNoBadSubstrings(
      markdown.replace(/data:[^)]+/g, "data:"),
      "claude-usage ok",
    );
  });

  it("shows both accounts, both machines' eligibility and the lane picks", async () => {
    const now = Date.now() / 1000;
    const account = (id: string, five: number, seven: number) => ({
      id,
      plan: null,
      fiveHourPct: five,
      sevenDayPct: seven,
      fiveHourResetsAt: now + 3600,
      sevenDayResetsAt: now + 86400,
      authOk: true,
      exhaustedUntil: null,
      updatedAt: now,
      freshness: "fresh" as const,
    });
    getQuotaMock.mockResolvedValue({
      ...(okQuota as UsageQuotaOk),
      accounts: [
        account("iu", 8, 88),
        { ...account("me", 3, 12), authOk: false }, // merged: this Mac's auth
      ],
      routing: {
        argo: [account("iu", 8, 88), account("me", 3, 12)],
        local: [
          account("iu", 8, 88),
          { ...account("me", 3, 12), authOk: false },
        ],
        picks: [
          { lane: "interactive", picked: "iu", reason: "home" },
          { lane: "wave", picked: "spill", reason: "no-eligible-account" },
        ],
      },
    });
    getTimeseriesMock.mockResolvedValue(timeseries);

    const renderer = await renderCommand(<ClaudeUsage />);
    await waitFor(
      () => renderer.root.findByType(Detail).props.isLoading === false,
    );
    const markdown = renderer.root.findByType(Detail).props.markdown as string;
    // Headline first: work goes to iu, me's login is broken on this Mac.
    expect(markdown).toContain("**Working on iu");
    expect(markdown).toContain("me: login expired");
    expect(markdown).toContain("| Interactive | iu | home account |");
    expect(markdown).toContain("| Waves | spill | no account has room |");
    expect(markdown).toContain("| me | ✗ login expired | ✓ eligible |"); // this Mac | mini
    expect(markdown).toContain("eligible on the mini, not on this Mac");
    const capacity = imageSvg(markdown, "Capacity");
    expect(capacity.indexOf("POOL")).toBeLessThan(capacity.indexOf("IU"));
    expect(capacity).toContain("login expired");
    assertNoBadSubstrings(
      markdown.replace(/data:[^)]+/g, "data:"),
      "claude-usage two accounts",
    );
  });

  it("says no sample yet, not an age from the epoch, when no account was ever sampled", async () => {
    isStaleHintMock.mockReturnValue(true);
    const none = (id: string) => ({
      id,
      plan: null,
      fiveHourPct: null,
      sevenDayPct: null,
      fiveHourResetsAt: null,
      sevenDayResetsAt: null,
      authOk: true,
      exhaustedUntil: null,
      updatedAt: 0,
      freshness: "none" as const,
    });
    getQuotaMock.mockResolvedValue({
      ...(okQuota as UsageQuotaOk),
      fetched_at: 0,
      accounts: [none("iu"), none("me")],
    });
    getTimeseriesMock.mockResolvedValue(timeseries);

    const renderer = await renderCommand(<ClaudeUsage />);
    await waitFor(
      () => renderer.root.findByType(Detail).props.isLoading === false,
    );
    const markdown = renderer.root.findByType(Detail).props.markdown as string;
    const text = markdown.replace(/data:[^)]+/g, "data:");
    expect(text).toContain("_Stale — No quota sample yet._");
    expect(text).not.toMatch(/last fetched/);
    expect(text).not.toContain("1970");
    assertNoBadSubstrings(text, "claude-usage no sample");
  });

  it("shows the quota error text when the quota fetch fails", async () => {
    getQuotaMock.mockResolvedValue({
      error: "No Claude quota data",
      fetched_at: 0,
    });
    getTimeseriesMock.mockResolvedValue(timeseries);

    const renderer = await renderCommand(<ClaudeUsage />);
    await waitFor(
      () => renderer.root.findByType(Detail).props.isLoading === false,
    );
    const markdown = renderer.root.findByType(Detail).props.markdown as string;
    expect(markdown).toContain("No Claude quota data");
    assertNoBadSubstrings(markdown, "claude-usage quota error");
  });

  it("shows the spend-offline banner over cached spend when only spend fails", async () => {
    getQuotaMock.mockResolvedValue(okQuota);
    getTimeseriesMock.mockResolvedValueOnce(timeseries);
    const renderer = await renderCommand(<ClaudeUsage />);
    await waitFor(
      () => renderer.root.findByType(Detail).props.isLoading === false,
    );

    getTimeseriesMock.mockRejectedValue(new Error("ECONNREFUSED"));
    const refresh = renderer.root
      .findAllByType(Action)
      .find((a) => a.props.title === "Refresh")!;
    await act(async () => {
      refresh.props.onAction();
    });
    await waitFor(
      () => renderer.root.findByType(Detail).props.isLoading === false,
    );

    const markdown = renderer.root.findByType(Detail).props.markdown as string;
    expect(markdown).toContain("Spend server not reachable");
    expect(imageSvg(markdown, "Pace and spend")).toContain(">TODAY<"); // still showing cached spend
    assertNoBadSubstrings(markdown, "claude-usage spend offline");
  });
});
