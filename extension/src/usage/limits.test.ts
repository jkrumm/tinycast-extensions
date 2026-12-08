import { describe, expect, it } from "vitest";
import { WEEK_SECONDS, quotaLimits, weeklyPace } from "./limits";
import { UsageQuotaOk } from "./types";

const QUOTA: UsageQuotaOk = {
  five_hour: { utilization: 12.0, resets_at_epoch: 1791554399 },
  seven_day: { utilization: 14.0, resets_at_epoch: 1791993599 },
  fetched_at: 1791553760,
};

describe("quotaLimits", () => {
  it("never swaps the weekly and the 5h session (12 % shown, weekly 14 %)", () => {
    const { weekly, session } = quotaLimits(QUOTA);
    expect(weekly.percent).toBe(14);
    expect(weekly.resetsAt).toBe(1791993599);
    expect(session.percent).toBe(12);
  });
});

describe("weeklyPace", () => {
  const reset = 1_000_000_000;
  const start = reset - WEEK_SECONDS;
  const at = (fraction: number) => start + fraction * WEEK_SECONDS;
  const week = (percent: number | null) => ({
    label: "Weekly",
    percent,
    resetsAt: reset,
  });

  it("is on track below 90 % projected", () => {
    const pace = weeklyPace(week(14), at(0.32))!;
    expect(pace.elapsed).toBeCloseTo(32);
    expect(pace.projected).toBeCloseTo(43.75);
    expect(pace.status).toBe("on-track");
    expect(pace.runsOutAt).toBeNull();
  });

  it("is tight from 90 % projected", () => {
    expect(weeklyPace(week(47), at(0.5))!.status).toBe("tight");
  });

  it("is ahead past 100 % and says when it runs out", () => {
    const pace = weeklyPace(week(60), at(0.5))!;
    expect(pace.status).toBe("ahead");
    expect(pace.projected).toBeCloseTo(120);
    // 60 % in half a week → 100 % after 5/6 of it
    expect(pace.runsOutAt).toBeCloseTo(at(5 / 6));
  });

  it("does not project in the first hours of the week", () => {
    const pace = weeklyPace(week(5), at(0.01))!;
    expect(pace.status).toBe("early");
    expect(pace.projected).toBeNull();
  });

  it("is null without a percent or a reset", () => {
    expect(weeklyPace(week(null), at(0.5))).toBeNull();
    expect(
      weeklyPace({ label: "Weekly", percent: 10, resetsAt: null }, at(0.5)),
    ).toBeNull();
  });

  it("clamps a clock past the reset to the full week", () => {
    const pace = weeklyPace(week(40), reset + 3600)!;
    expect(pace.elapsed).toBe(100);
    expect(pace.projected).toBeCloseTo(40);
  });
});
