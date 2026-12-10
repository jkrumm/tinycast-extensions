import { describe, expect, it } from "vitest";
import {
  parseDecision,
  parseInbox,
  parseScanCheck,
  parseScanLog,
  parseScanState,
  routeError,
} from "./parse";

const json = (value: unknown): string => JSON.stringify(value);

describe("parseScanState", () => {
  it("reads a pending scan with its actions", () => {
    const state = parseScanState(
      json({
        ok: true,
        pending: {
          parts: [
            {
              mode: "fronts",
              fileName: "scan-a-vorne.pdf",
              pages: 9,
              at: 1000,
            },
          ],
          scanning: false,
          needsAttention: false,
        },
        actions: [
          {
            id: "scan-backs",
            group: "main",
            command: "paper scan start --mode backs",
          },
        ],
      }),
    );
    expect(state).toEqual({
      ok: true,
      pending: {
        parts: [
          { mode: "fronts", fileName: "scan-a-vorne.pdf", pages: 9, at: 1000 },
        ],
        scanning: false,
        needsAttention: false,
        attention: null,
      },
      progress: null,
      lastResult: null,
      actions: [{ id: "scan-backs", group: "main" }],
    });
  });

  it("reads the progress and the last result", () => {
    const state = parseScanState(
      json({
        ok: true,
        pending: null,
        progress: { mode: "feeder", page: 7, startedAt: 5000, pid: 1 },
        lastResult: {
          at: 9000,
          action: "submit",
          ok: true,
          message: "Filed: 3 pages",
          pages: 3,
        },
        actions: [],
      }),
    );
    expect(state.ok && state.progress).toEqual({
      mode: "feeder",
      page: 7,
      startedAt: 5000,
    });
    expect(state.ok && state.lastResult).toEqual({
      at: 9000,
      action: "submit",
      ok: true,
      message: "Filed: 3 pages",
    });
  });

  it("reads an empty line as paper did not answer", () => {
    expect(parseScanState("")).toEqual({
      ok: false,
      message: "paper did not answer",
    });
    expect(parseScanState("not json")).toEqual({
      ok: false,
      message: "paper did not answer",
    });
  });

  it("carries paper's message on ok:false", () => {
    expect(
      parseScanState(json({ ok: false, message: "Scanner busy" })),
    ).toEqual({
      ok: false,
      message: "Scanner busy",
    });
  });

  it("drops unknown action groups and keeps no command string", () => {
    const state = parseScanState(
      json({
        ok: true,
        pending: null,
        actions: [
          { id: "submit", group: "main", command: "rm -rf ~" },
          { id: "odd", group: "elsewhere", command: "x" },
          { id: "", group: "main", command: "y" },
        ],
      }),
    );
    expect(state.ok && state.actions).toEqual([
      { id: "submit", group: "main" },
    ]);
    expect(JSON.stringify(state)).not.toContain("rm -rf");
  });

  it("never lets a malformed field become undefined or NaN", () => {
    const state = parseScanState(
      json({
        ok: true,
        pending: {
          parts: [
            { mode: 7, fileName: null, pages: "nine", at: "later" },
            "junk",
          ],
          scanning: "yes",
          needsAttention: 1,
        },
        progress: { mode: "fronts", page: "3", startedAt: null },
        lastResult: "nope",
      }),
    );
    expect(state.ok).toBe(true);
    if (!state.ok) return;
    expect(state.pending?.parts).toEqual([
      { mode: "", fileName: "", pages: 0, at: null },
    ]);
    expect(state.pending?.scanning).toBe(false);
    expect(state.pending?.needsAttention).toBe(false);
    expect(state.progress).toEqual({
      mode: "fronts",
      page: null,
      startedAt: null,
    });
    expect(state.lastResult).toBeNull();
    expect(JSON.stringify(state)).not.toMatch(/NaN|undefined/);
  });

  it("treats pending with no parts as nothing pending", () => {
    const state = parseScanState(
      json({ ok: true, pending: { parts: [] }, actions: [] }),
    );
    expect(state.ok && state.pending).toBeNull();
  });
});

describe("parseScanCheck", () => {
  it("reads a passing check", () => {
    expect(
      parseScanCheck(
        json({
          ok: true,
          message: "Ready",
          mode: "feeder",
          scanner: "Idle",
          feeder: "ScannerAdfLoaded",
        }),
      ),
    ).toEqual({
      ok: true,
      message: "Ready",
      mode: "feeder",
      scanner: "Idle",
      feeder: "ScannerAdfLoaded",
    });
  });

  it("reads an empty feeder as a failed check with its message", () => {
    const check = parseScanCheck(
      json({
        ok: false,
        message: "No paper in the feeder",
        mode: "feeder",
        feeder: "ScannerAdfEmpty",
      }),
    );
    expect(check.ok).toBe(false);
    expect(check.message).toBe("No paper in the feeder");
    expect(check.feeder).toBe("ScannerAdfEmpty");
  });

  it("reads a silent paper as a failed check", () => {
    expect(parseScanCheck("")).toEqual({
      ok: false,
      message: "paper did not answer",
      mode: null,
      scanner: null,
      feeder: null,
    });
  });
});

describe("parseInbox", () => {
  const FILED = {
    title: "Example",
    issuer: "Example Insurance",
    kind: "insurance",
    date: "2026-01-02",
    tags: [],
    summary: "",
    exists: true,
  };

  it("reads the route's body: drops side files of a pair, keeps the split proposal", () => {
    const inbox = parseInbox({
      waiting: [{ name: "a.pdf", mtime: 1 }],
      review: [
        {
          name: "b.pdf",
          mtime: 2,
          reason: "Two documents?",
          proposal: {
            kind: null,
            date: null,
            split: { documents: 2, ranges: ["1-3", "4"], starts: [4] },
          },
          sides: { fronts: ["b-vorne.pdf"], backs: ["b-hinten.pdf"] },
          sideOf: null,
        },
        {
          name: "b-hinten.pdf",
          mtime: 2,
          reason: null,
          proposal: null,
          sides: null,
          sideOf: "b.pdf",
        },
      ],
      done: [],
      filed: [FILED],
      filedAsOf: 1700,
    });
    expect(inbox).toEqual({
      ok: true,
      waiting: [{ name: "a.pdf", size: null }],
      review: [
        {
          name: "b.pdf",
          reason: "Two documents?",
          proposal: {
            kind: null,
            split: { documents: 2, ranges: ["1-3", "4"], starts: [4] },
          },
        },
      ],
      filed: [
        {
          title: "Example",
          issuer: "Example Insurance",
          kind: "insurance",
          date: "2026-01-02",
        },
      ],
      filedAsOf: 1700,
      filedNote: null,
    });
  });

  it("reads an empty inbox", () => {
    expect(
      parseInbox({ waiting: [], review: [], done: [], filed: [] }),
    ).toEqual({
      ok: true,
      waiting: [],
      review: [],
      filed: [],
      filedAsOf: null,
      filedNote: null,
    });
  });

  it.each([
    ["an error body", { error: "paper is unavailable" }],
    ["nothing", undefined],
    ["a string", "<html>"],
  ])("reads %s as a failure", (_name, body) => {
    expect(parseInbox(body).ok).toBe(false);
  });
});

describe("routeError", () => {
  it("takes the route's error text from an HTTP error", () => {
    expect(
      routeError(new Error(`409: ${json({ error: "not in review" })}`)),
    ).toBe("not in review");
  });

  it("names the status when the body has no error text", () => {
    expect(routeError(new Error("502: <html>Bad Gateway</html>"))).toBe(
      "Argo answered 502",
    );
  });

  it("keeps another error's message and names a timeout", () => {
    expect(routeError(new Error("fetch failed"))).toBe("fetch failed");
    const aborted = new Error("This operation was aborted");
    aborted.name = "AbortError";
    expect(routeError(aborted)).toBe("Argo did not answer");
  });
});

describe("parseDecision", () => {
  it("reads the route's message", () => {
    expect(
      parseDecision({ message: "Decided", name: "a--single.pdf" }),
    ).toEqual({ ok: true, message: "Decided" });
  });

  it("fails without a message", () => {
    expect(parseDecision(undefined).ok).toBe(false);
  });
});

describe("parseScanLog", () => {
  it("reads the lines and a failure", () => {
    expect(
      parseScanLog(json({ ok: true, path: "/s/scan.log", lines: ["a", "b"] })),
    ).toEqual({
      ok: true,
      lines: ["a", "b"],
    });
    expect(parseScanLog("")).toEqual({
      ok: false,
      message: "paper did not answer",
    });
  });
});
