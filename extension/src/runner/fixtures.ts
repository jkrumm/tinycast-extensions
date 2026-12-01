// One `runner-mode status --json` line as dotfiles prints it.
export const statusJson = (over: Record<string, unknown> = {}): string =>
  JSON.stringify({
    schema: 2,
    at: "2026-12-01T10:00:00Z",
    mode: "auto",
    state: "serving",
    eligible: true,
    reasons: [],
    home: true,
    power: "ac",
    lidClosed: false,
    idleSeconds: 900,
    vm: { profile: "steps", running: true },
    slots: { offered: 4, inUse: 1, why: "idle" },
    factoryLastSeen: "2026-12-01T09:57:00Z",
    ...over,
  });
