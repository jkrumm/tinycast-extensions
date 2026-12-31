import { describe, it, expect } from "vitest";
import {
  formatUtilization,
  formatRelativeReset,
  formatSpend,
  formatWeekdayTime,
  fetchedAgeMinutes,
  usageTileStatus,
} from "./format";
import { quotaLimits } from "./limits";
import { UsageQuota } from "./types";

describe("formatUtilization", () => {
  it("renders a percentage rounded to the nearest integer", () => {
    expect(formatUtilization({ utilization: 12.4, resets_at_epoch: 0 })).toBe(
      "12%",
    );
    expect(formatUtilization({ utilization: 12.6, resets_at_epoch: 0 })).toBe(
      "13%",
    );
  });

  it("renders an em dash for null utilization", () => {
    expect(
      formatUtilization({ utilization: null, resets_at_epoch: null }),
    ).toBe("—");
  });
});

describe("formatRelativeReset", () => {
  it("renders an em dash for null", () => {
    expect(formatRelativeReset(null)).toBe("—");
  });

  it("renders 'now' once the reset has passed", () => {
    expect(formatRelativeReset(Date.now() / 1000 - 10)).toBe("now");
  });

  it("renders minutes under an hour", () => {
    const epoch = Date.now() / 1000 + 30 * 60;
    expect(formatRelativeReset(epoch)).toBe("30m");
  });

  it("renders hours and minutes under a day", () => {
    const epoch = Date.now() / 1000 + (3 * 60 + 15) * 60;
    expect(formatRelativeReset(epoch)).toBe("3h 15m");
  });

  it("renders whole hours without minutes", () => {
    const epoch = Date.now() / 1000 + 4 * 60 * 60;
    expect(formatRelativeReset(epoch)).toBe("4h");
  });

  it("renders whole days at 24h+", () => {
    const epoch = Date.now() / 1000 + 2 * 24 * 60 * 60;
    expect(formatRelativeReset(epoch)).toBe("2d");
  });

  it("renders days and hours for the weekly reset", () => {
    const now = 1_000_000_000_000;
    const epoch = now / 1000 + (5 * 24 + 2) * 3600 + 600;
    expect(formatRelativeReset(epoch, now)).toBe("5d 2h");
  });
});

describe("formatSpend", () => {
  it("renders two decimal dollars", () => {
    expect(formatSpend(1.5)).toBe("$1.50");
    expect(formatSpend(0)).toBe("$0.00");
    expect(formatSpend(12.345)).toBe("$12.35");
  });
});

const QUOTA: UsageQuota = {
  five_hour: { utilization: 12.0, resets_at_epoch: 1791554399 },
  seven_day: { utilization: 14.0, resets_at_epoch: 1791993599 },
  fetched_at: 1791553760,
};

describe("usageTileStatus", () => {
  it("leads with the weekly", () => {
    if ("error" in QUOTA) throw new Error("fixture");
    expect(usageTileStatus(quotaLimits(QUOTA))).toBe("7d 14% · 5h 12%");
  });
});

describe("formatWeekdayTime", () => {
  it("renders the local weekday and time", () => {
    const local = new Date(2026, 9, 14, 18, 5).getTime() / 1000; // a Wednesday
    expect(formatWeekdayTime(local)).toBe("Wed 18:05");
  });
});

describe("fetchedAgeMinutes", () => {
  it("is null when fetched_at is 0 (no account was ever sampled)", () => {
    expect(fetchedAgeMinutes(0, Date.now())).toBeNull();
  });

  it("counts whole minutes since a real fetch", () => {
    const now = 1_800_000_000_000;
    expect(fetchedAgeMinutes(1_800_000_000 - 90 * 60, now)).toBe(90);
  });
});
