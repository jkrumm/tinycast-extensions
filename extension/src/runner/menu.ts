// What the menu bar shows for one reading, and which `runner-mode` arguments
// each clickable row spawns. Pure — no @raycast/api.

import { formatAge } from "../lib/freshness";
import { RunnerMode, RunnerReading, RunnerState } from "./parse";

const REASONS: Record<string, string> = {
  "mode-off": "mode is Off",
  away: "not on the home network",
  "home-unset": "no home network set",
  battery: "on battery power",
  "weak-charger": "charger under 60 W",
  "power-settling": "back on power, waiting a minute",
  "lid-closed": "lid closed without a dock",
  "vm-down": "test VM is down",
  "vm-starting": "test VM is starting",
  "factory-unseen": "factory has not checked in for 15 min",
};

// A word added later shows as it is.
export const reasonWords = (reason: string): string =>
  REASONS[reason] ?? reason;

const STATES: Record<RunnerState, string> = {
  serving: "Serving",
  blocked: "Blocked",
  off: "Off",
};

const MODES: { mode: RunnerMode; title: string }[] = [
  { mode: "on", title: "On" },
  { mode: "auto", title: "Auto" },
  { mode: "off", title: "Off" },
];

export interface RunnerChoice {
  title: string;
  args: string[];
  checked: boolean;
}

export interface RunnerMenu {
  // serving: filled, blocked: filled orange, off: empty ring.
  icon: RunnerState;
  headline: string;
  details: string[];
  modes: RunnerChoice[];
  home: RunnerChoice;
}

function factorySeen(at: string | null, now: number): string {
  const seen = at === null ? NaN : Date.parse(at);
  return `Factory last seen: ${Number.isNaN(seen) ? "never" : formatAge(seen, now)}`;
}

export function runnerMenu(
  reading: RunnerReading,
  now: number = Date.now(),
): RunnerMenu {
  const status = reading.ok ? reading.status : null;
  const reasons = status?.reasons.map(reasonWords).join(", ");
  return {
    icon: status?.state ?? "blocked",
    headline: reading.ok
      ? [STATES[reading.status.state], reasons].filter(Boolean).join(": ")
      : `Blocked: ${reading.error}`,
    details: status
      ? [
          `Slots: ${status.slots.offered} offered, ${status.slots.inUse ?? "unknown"} in use`,
          factorySeen(status.factoryLastSeen, now),
        ]
      : [],
    modes: MODES.map(({ mode, title }) => ({
      title,
      args: [mode],
      checked: status?.mode === mode,
    })),
    home: {
      title: "This network is home",
      args: ["home", "set"],
      checked: status?.home === true,
    },
  };
}
