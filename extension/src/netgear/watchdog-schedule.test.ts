import { describe, expect, it } from "vitest";
import { shouldLogWatchdogEvent } from "./watchdog-schedule";
import type { WatchdogEvent } from "./watchdog";

const NOW = 1_000_000;
const ev = (kind: WatchdogEvent["kind"]): WatchdogEvent => ({
  at: NOW,
  kind,
  message: kind,
});
describe("shouldLogWatchdogEvent", () => {
  it("skips routine kinds", () => {
    for (const kind of ["ok", "idle", "in-progress"] as const) {
      expect(shouldLogWatchdogEvent(ev(kind), [])).toBe(false);
    }
  });

  it("logs non-routine kinds", () => {
    expect(shouldLogWatchdogEvent(ev("reconnect-failed"), [])).toBe(true);
  });

  it("leaves one line for 60 equal needs-pin ticks", () => {
    const events: WatchdogEvent[] = [];
    let logged = 0;
    for (let i = 0; i < 60; i++) {
      events.unshift(ev("in-progress"));
      if (shouldLogWatchdogEvent(ev("needs-pin"), events)) logged++;
      events.unshift(ev("needs-pin"));
    }
    expect(logged).toBe(1);
  });

  it("logs a lasting state again when it changes", () => {
    const blocked = { ...ev("sim-problem"), message: "SIM Blocked" };
    expect(shouldLogWatchdogEvent(blocked, [ev("sim-problem")])).toBe(true);
  });

  it("logs only the first of a streak, ignoring in-progress breadcrumbs", () => {
    expect(shouldLogWatchdogEvent(ev("no-service"), [ev("ok")])).toBe(true);
    expect(
      shouldLogWatchdogEvent(ev("no-service"), [
        ev("in-progress"),
        ev("no-service"),
      ]),
    ).toBe(false);
  });
});
