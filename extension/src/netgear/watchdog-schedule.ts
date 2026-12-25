// Pure logging policy for watchdog ticks — no `@raycast/api` import, so it is
// unit-tested directly.

import type { WatchdogEvent } from "./watchdog";

// Routine kinds stay out of the file log: one line a minute of "ok" would
// bury the interesting lines and rotate them out.
const UNLOGGED_KINDS: ReadonlySet<WatchdogEvent["kind"]> = new Set([
  "ok",
  "idle",
  "in-progress",
]);

// Lasting states repeat every tick — only a change (of kind or message) is
// logged; in-progress breadcrumbs don't break a streak.
const STREAK_KINDS: ReadonlySet<WatchdogEvent["kind"]> = new Set([
  "battery-empty",
  "no-service",
  "needs-pin",
  "sim-problem",
  "no-password",
]);

export function shouldLogWatchdogEvent(
  event: WatchdogEvent,
  previous: readonly WatchdogEvent[],
): boolean {
  if (UNLOGGED_KINDS.has(event.kind)) return false;
  if (!STREAK_KINDS.has(event.kind)) return true;
  const last = previous.find((e) => e.kind !== "in-progress");
  return last?.kind !== event.kind || last.message !== event.message;
}
