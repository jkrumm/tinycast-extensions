// `runner-mode status --json`, schema 2: the contract with dotfiles, which
// writes it (docs/macbook.md § Runner mode there). Pure — no @raycast/api.

export const RUNNER_SCHEMA = 2;

export type RunnerState = "serving" | "blocked" | "off";
export type RunnerMode = "on" | "auto" | "off";

export interface RunnerStatus {
  mode: RunnerMode;
  state: RunnerState;
  reasons: string[];
  // null: no home network recorded yet.
  home: boolean | null;
  slots: { offered: number; inUse: number };
  factoryLastSeen: string | null;
}

// Plain JSON, so useCachedPromise can persist it.
export type RunnerReading =
  { ok: true; status: RunnerStatus } | { ok: false; error: string };

const failed = (error: string): RunnerReading => ({ ok: false, error });

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const oneOf = <T extends string>(values: readonly T[], v: unknown): v is T =>
  values.includes(v as T);

export function parseStatus(stdout: string): RunnerReading {
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    return failed("runner-mode did not print JSON");
  }
  if (!isRecord(raw)) return failed("runner-mode did not print a status");
  if (raw.schema !== RUNNER_SCHEMA)
    return failed(
      `status schema ${String(raw.schema)}, expected ${RUNNER_SCHEMA}: run dotfiles-sync`,
    );
  const { mode, state, reasons, home, slots, factoryLastSeen } = raw;
  if (
    !oneOf(["on", "auto", "off"] as const, mode) ||
    !oneOf(["serving", "blocked", "off"] as const, state) ||
    !Array.isArray(reasons) ||
    !reasons.every((r) => typeof r === "string") ||
    !(home === null || typeof home === "boolean") ||
    !isRecord(slots) ||
    typeof slots.offered !== "number" ||
    typeof slots.inUse !== "number" ||
    !(factoryLastSeen === null || typeof factoryLastSeen === "string")
  )
    return failed("runner-mode status is missing a field");
  return {
    ok: true,
    status: {
      mode,
      state,
      reasons,
      home,
      slots: { offered: slots.offered, inUse: slots.inUse },
      factoryLastSeen,
    },
  };
}
