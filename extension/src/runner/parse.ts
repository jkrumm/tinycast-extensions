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
  // inUse null: runner-mode could not read docker.
  slots: { offered: number; inUse: number | null };
  factoryLastSeen: string | null;
}

// Plain JSON: the menu bar keeps the last one in LocalStorage.
export type RunnerReading =
  { ok: true; status: RunnerStatus } | { ok: false; error: string };

const failed = (error: string): RunnerReading => ({ ok: false, error });

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const oneOf = <T extends string>(values: readonly T[], v: unknown): v is T =>
  values.includes(v as T);

// The reading kept in LocalStorage, checked like a fresh one; null when it
// does not fit (an older shape, a damaged value).
export function parseStored(json: string): RunnerReading | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  if (raw.ok === false)
    return typeof raw.error === "string" ? failed(raw.error) : null;
  if (raw.ok !== true || !isRecord(raw.status)) return null;
  const reading = parseStatus(
    JSON.stringify({ ...raw.status, schema: RUNNER_SCHEMA }),
  );
  return reading.ok ? reading : null;
}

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
    !(slots.inUse === null || typeof slots.inUse === "number") ||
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
