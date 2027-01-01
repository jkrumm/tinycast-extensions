import { describe, expect, it } from "vitest";
import { parseStatus, parseStored } from "./parse";
import { statusJson } from "./fixtures";

describe("parseStatus", () => {
  it("reads a schema 2 status", () => {
    expect(parseStatus(statusJson())).toEqual({
      ok: true,
      status: {
        mode: "auto",
        state: "serving",
        reasons: [],
        home: true,
        slots: { offered: 4, inUse: 1 },
        factoryLastSeen: "2026-12-01T09:57:00Z",
      },
    });
  });

  it("keeps a null home and a null factoryLastSeen", () => {
    const reading = parseStatus(
      statusJson({ home: null, factoryLastSeen: null }),
    );
    expect(reading).toMatchObject({
      ok: true,
      status: { home: null, factoryLastSeen: null },
    });
  });

  it("keeps a null slots.inUse, also from the stored reading", () => {
    const reading = parseStatus(
      statusJson({ slots: { offered: 4, inUse: null } }),
    );
    expect(reading).toMatchObject({
      ok: true,
      status: { slots: { offered: 4, inUse: null } },
    });
    expect(parseStored(JSON.stringify(reading))).toEqual(reading);
  });

  it.each([
    ["", "did not print JSON"],
    ["runner-mode: boom", "did not print JSON"],
    ["[]", "did not print a status"],
    [statusJson({ schema: 1 }), "schema 1, expected 2"],
    [statusJson({ state: "asleep" }), "missing a field"],
    [statusJson({ slots: null }), "missing a field"],
  ])("rejects %j", (stdout, error) => {
    expect(parseStatus(stdout)).toEqual({
      ok: false,
      error: expect.stringContaining(error),
    });
  });
});
