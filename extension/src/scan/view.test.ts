import { describe, expect, it } from "vitest";
import {
  actionRows,
  checkMode,
  filedRows,
  filedTitle,
  flowActions,
  headline,
  inboxPollMs,
  journey,
  pendingSummary,
  POLL_INBOX_BUSY_MS,
  POLL_INBOX_IDLE_MS,
  POLL_SCAN_ACTIVE_MS,
  POLL_SCAN_IDLE_MS,
  pollMs,
  resultToast,
  reviewRows,
  scanningRow,
  sizeText,
  tileStatus,
} from "./view";
import {
  parseInbox,
  parseScanCheck,
  parseScanState,
  ScanCheck,
  ScanState,
} from "./parse";
import { FIXTURES, SILENT } from "./fixtures";

const NOW = 1_000_000_000_000;
const MIN = 60_000;

const scanWith = (overrides: Record<string, unknown>): ScanState =>
  parseScanState(
    JSON.stringify({
      ok: true,
      pending: null,
      progress: null,
      lastResult: null,
      actions: [],
      ...overrides,
    }),
  );

const part = (mode: string, pages: number) => ({
  mode,
  fileName: `scan-2026-01-02-101500-${mode}.pdf`,
  pages,
  at: NOW - 2 * MIN,
});

const pending = (parts: unknown[], extra: Record<string, unknown> = {}) => ({
  parts,
  scanning: false,
  needsAttention: false,
  ...extra,
});

const FOOTER = [
  { id: "open-log", group: "footer", command: "paper scan log" },
  { id: "refresh", group: "footer", command: "paper scan status" },
];

const IDLE = scanWith({
  actions: [
    {
      id: "scan-document",
      group: "main",
      command: "paper scan start --mode feeder",
    },
    {
      id: "scan-fronts",
      group: "main",
      command: "paper scan start --mode fronts",
    },
    {
      id: "scan-flatbed",
      group: "main",
      command: "paper scan start --mode flatbed",
    },
    ...FOOTER,
  ],
});

const EMPTY_FEEDER: ScanCheck = parseScanCheck(
  JSON.stringify({
    ok: false,
    message: "No paper in the feeder",
    feeder: "ScannerAdfEmpty",
  }),
);
const LOADED: ScanCheck = parseScanCheck(
  JSON.stringify({ ok: true, message: "Ready", feeder: "ScannerAdfLoaded" }),
);
const NO_INBOX = parseInbox({ waiting: [], review: [], done: [], filed: [] });

const stepsOf = (steps: ReturnType<typeof journey>) =>
  steps.map((s) => [s.id, s.state, s.subtitle, s.tag ?? null]);

describe("journey", () => {
  it("asks for the paper when the feeder is empty", () => {
    expect(stepsOf(journey(IDLE, EMPTY_FEEDER, NO_INBOX, NOW))).toEqual([
      [
        "load",
        "current",
        "Put the stack in the feeder, or one sheet on the glass",
        null,
      ],
      ["scan", "todo", "Scan the sheets in the feeder", null],
      [
        "submit",
        "todo",
        "After the last sheet, count the pages and submit",
        null,
      ],
      [
        "filing",
        "todo",
        "After Submit the pipeline files it within about 5 minutes",
        null,
      ],
    ]);
  });

  it("shows the scanner being checked while the check is still out", () => {
    const [load] = journey(IDLE, null, NO_INBOX, NOW);
    expect(load).toMatchObject({
      state: "current",
      subtitle: "Checking the scanner…",
    });
  });

  it("marks the load done when the feeder is loaded", () => {
    const [load] = journey(IDLE, LOADED, NO_INBOX, NOW);
    expect(load).toMatchObject({
      state: "done",
      subtitle: "Paper is in the feeder",
    });
  });

  it("fails the load with the check's message for any other failed check", () => {
    const busy = parseScanCheck(
      JSON.stringify({
        ok: false,
        message: "Scanner busy",
        feeder: "ScannerAdfLoaded",
      }),
    );
    const [load] = journey(IDLE, busy, NO_INBOX, NOW);
    expect(load).toMatchObject({ state: "failed", subtitle: "Scanner busy" });
  });

  it("shows the running fronts scan with its page and elapsed time", () => {
    const scan = scanWith({
      progress: { mode: "fronts", page: 7, startedAt: NOW - 42_000, pid: 1 },
      actions: FOOTER,
    });
    const steps = journey(scan, null, NO_INBOX, NOW);
    expect(steps[0]).toMatchObject({ id: "load", state: "done" });
    expect(steps[1]).toMatchObject({
      id: "scan",
      title: "Scan the fronts",
      state: "current",
      subtitle: "Page 7 · 0:42",
    });
    expect(steps[2]).toMatchObject({ id: "backs", state: "todo" });
    expect(steps[3]).toMatchObject({ id: "submit", state: "todo" });
  });

  it("shows a feeder scan without a fronts title and with a bare elapsed time", () => {
    const scan = scanWith({
      progress: { mode: "feeder", page: null, startedAt: NOW - 5_000, pid: 1 },
      actions: FOOTER,
    });
    const steps = journey(scan, null, NO_INBOX, NOW);
    expect(steps.map((s) => s.id)).toEqual([
      "load",
      "scan",
      "submit",
      "filing",
    ]);
    expect(steps[1]).toMatchObject({
      title: "Scan",
      state: "current",
      subtitle: "0:05",
    });
  });

  it("marks the fronts scanned with their page count and asks to turn the stack", () => {
    const scan = scanWith({
      pending: pending([part("fronts", 9)]),
      actions: [{ id: "scan-backs", group: "main", command: "x" }, ...FOOTER],
    });
    expect(stepsOf(journey(scan, null, NO_INBOX, NOW))).toEqual([
      ["load", "done", "Paper is loaded", null],
      ["scan", "done", "Scanned", "9 pages"],
      [
        "backs",
        "current",
        "Turn the stack over and put it back in the feeder",
        null,
      ],
      [
        "submit",
        "todo",
        "After the last sheet, count the pages and submit",
        null,
      ],
      [
        "filing",
        "todo",
        "After Submit the pipeline files it within about 5 minutes",
        null,
      ],
    ]);
  });

  it("runs the backs with page and elapsed time while they scan", () => {
    const scan = scanWith({
      pending: pending([part("fronts", 9)]),
      progress: { mode: "backs", page: 2, startedAt: NOW - 10_000, pid: 1 },
      actions: FOOTER,
    });
    const steps = journey(scan, null, NO_INBOX, NOW);
    expect(steps[1]).toMatchObject({
      id: "scan",
      state: "done",
      tag: "9 pages",
    });
    expect(steps[2]).toMatchObject({
      id: "backs",
      state: "current",
      subtitle: "Page 2 · 0:10",
    });
    expect(steps[3]).toMatchObject({ id: "submit", state: "todo" });
  });

  it("counts a Scan More on a double-sided scan as the backs", () => {
    const scan = scanWith({
      pending: pending([part("fronts", 9), part("backs", 6)]),
      progress: { mode: "more", page: 1, startedAt: NOW - 5_000, pid: 1 },
      actions: FOOTER,
    });
    const steps = journey(scan, null, NO_INBOX, NOW);
    expect(steps[1]).toMatchObject({ id: "scan", state: "done" });
    expect(steps[2]).toMatchObject({
      id: "backs",
      state: "current",
      subtitle: "Page 1 · 0:05",
    });
  });

  it("says the fronts had more sheets when the backs count differs", () => {
    const scan = scanWith({
      pending: pending([part("fronts", 9), part("backs", 8)]),
      actions: FOOTER,
    });
    const steps = journey(scan, null, NO_INBOX, NOW);
    expect(steps[2]).toMatchObject({
      id: "backs",
      state: "done",
      subtitle: "fronts had 9",
      tag: "8 pages",
    });
    expect(steps[3]).toMatchObject({
      id: "submit",
      state: "current",
      subtitle: "9 fronts + 8 backs = 17 pages",
    });
  });

  it("says the backs match when both counts are equal", () => {
    const scan = scanWith({
      pending: pending([part("fronts", 9), part("backs", 9)]),
      actions: FOOTER,
    });
    expect(journey(scan, null, NO_INBOX, NOW)[2]).toMatchObject({
      subtitle: "Backs match the fronts",
    });
  });

  it("counts the pages of a single pending part for submit", () => {
    const scan = scanWith({
      pending: pending([part("feeder", 17)]),
      actions: FOOTER,
    });
    const steps = journey(scan, null, NO_INBOX, NOW);
    expect(steps.map((s) => s.id)).toEqual([
      "load",
      "scan",
      "submit",
      "filing",
    ]);
    expect(steps[2]).toMatchObject({
      state: "current",
      subtitle: "17 pages: count the sheets, then Submit Scan",
    });
  });

  it("fails submit with the attention when the last Scan More failed", () => {
    const scan = scanWith({
      pending: pending([part("feeder", 17)], {
        needsAttention: true,
        attention: "the added sheets were blank",
      }),
      actions: FOOTER,
    });
    expect(journey(scan, null, NO_INBOX, NOW)[2]).toMatchObject({
      id: "submit",
      state: "failed",
      subtitle: "Last batch failed: the added sheets were blank",
    });
  });

  it("says the pipeline has files waiting in the inbox", () => {
    const inbox = parseInbox({
      waiting: [
        { name: "a.pdf", mtime: 1 },
        { name: "b.pdf", mtime: 2 },
      ],
      review: [],
      filed: [],
    });
    const steps = journey(IDLE, EMPTY_FEEDER, inbox, NOW);
    expect(steps[3]).toMatchObject({
      id: "filing",
      state: "current",
      subtitle: "2 files in the inbox, the pipeline runs every 5 minutes",
    });
  });

  it("is done when a submit succeeded in the last 15 minutes and nothing waits", () => {
    const scan = scanWith({
      lastResult: {
        at: NOW - 3 * MIN,
        action: "submit",
        ok: true,
        message: "Filed: 9 pages",
      },
      actions: FOOTER,
    });
    expect(journey(scan, EMPTY_FEEDER, NO_INBOX, NOW)[3]).toMatchObject({
      state: "done",
      subtitle: "Picked up by the pipeline",
    });
  });

  it("says the inbox was not read, also right after a submit", () => {
    const scan = scanWith({
      lastResult: {
        at: NOW - 3 * MIN,
        action: "submit",
        ok: true,
        message: "Filed: 9 pages",
      },
      actions: FOOTER,
    });
    const failed = { ok: false, message: "unavailable" } as const;
    expect(journey(scan, EMPTY_FEEDER, failed, NOW)[3]).toMatchObject({
      state: "failed",
      subtitle: "The inbox was not read",
    });
    expect(journey(scan, EMPTY_FEEDER, undefined, NOW)[3]).toMatchObject({
      state: "current",
      subtitle: "Reading the inbox…",
    });
  });

  it("is not done for a submit older than 15 minutes", () => {
    const scan = scanWith({
      lastResult: {
        at: NOW - 16 * MIN,
        action: "submit",
        ok: true,
        message: "Filed",
      },
      actions: FOOTER,
    });
    expect(journey(scan, EMPTY_FEEDER, NO_INBOX, NOW)[3]).toMatchObject({
      state: "todo",
    });
  });

  it("returns no steps when paper did not answer", () => {
    expect(journey(SILENT.scan, null, undefined, NOW)).toEqual([]);
  });

  it("builds from every fixture without an undefined or NaN in any text", () => {
    for (const fixture of Object.values(FIXTURES)) {
      const text = JSON.stringify(
        journey(fixture.scan, fixture.check, fixture.inbox, NOW + 60_000),
      );
      expect(text).not.toMatch(/NaN|undefined/);
    }
  });
});

describe("headline", () => {
  it.each([
    [
      "scanning fronts",
      scanWith({
        progress: { mode: "fronts", page: 7, startedAt: NOW, pid: 1 },
      }),
      null,
      "Scanning fronts · page 7",
    ],
    [
      "last batch failed",
      scanWith({
        pending: pending([part("feeder", 3)], {
          needsAttention: true,
          attention: "x",
        }),
      }),
      null,
      "Last batch failed",
    ],
    [
      "fronts pending",
      scanWith({ pending: pending([part("fronts", 9)]) }),
      null,
      "9 fronts scanned, backs next",
    ],
    [
      "two parts",
      scanWith({ pending: pending([part("fronts", 9), part("backs", 8)]) }),
      null,
      "17 pages waiting for Submit",
    ],
    ["empty feeder", IDLE, EMPTY_FEEDER, "Feeder is empty"],
    ["idle", IDLE, null, "Ready"],
  ])("reads %s", (_name, scan, check, expected) => {
    expect(headline(scan, check as ScanCheck | null)).toBe(expected);
  });

  it("shows paper's failure when it did not answer", () => {
    expect(headline(SILENT.scan, null)).toBe("paper did not answer");
  });
});

describe("tileStatus", () => {
  it.each([
    ["Ready", IDLE],
    [
      "Scanning p. 7",
      scanWith({
        progress: { mode: "feeder", page: 7, startedAt: NOW, pid: 1 },
      }),
    ],
    [
      "Batch failed",
      scanWith({
        pending: pending([part("feeder", 3)], { needsAttention: true }),
      }),
    ],
    [
      "17 pages pending",
      scanWith({ pending: pending([part("fronts", 9), part("backs", 8)]) }),
    ],
    ["1 page pending", scanWith({ pending: pending([part("feeder", 1)]) })],
    ["Not reachable", SILENT.scan],
  ])("%s", (expected, scan) => {
    const text = tileStatus(scan);
    expect(text).toBe(expected);
    expect(text.length).toBeLessThanOrEqual(18);
  });
});

describe("flowActions", () => {
  it("builds the actions from the allowlist, first main action as primary", () => {
    const actions = flowActions(
      scanWith({
        pending: pending([part("fronts", 9)]),
        actions: [
          { id: "scan-backs", group: "main", command: "x" },
          { id: "scan-more", group: "main", command: "x" },
          { id: "submit-fronts", group: "main", command: "x" },
          { id: "discard", group: "main", command: "x" },
          { id: "scan-document", group: "new-scan", command: "x" },
          ...FOOTER,
        ],
      }),
    );
    expect(actions.main.map((a) => a.title)).toEqual([
      "Scan Backs",
      "Scan More (Append Pages)",
      "Submit Fronts Only",
      "Discard Scan",
    ]);
    expect(actions.main[3]).toMatchObject({
      id: "discard",
      confirm: "discard",
    });
    expect(actions.newScan.map((a) => a.title)).toEqual(["Scan Document"]);
    expect(actions.footer.map((a) => a.title)).toEqual([
      "Open Scan Log",
      "Refresh",
    ]);
  });

  it("ignores an unknown id and never uses a command string", () => {
    const scan = scanWith({
      actions: [
        { id: "delete-everything", group: "main", command: "rm -rf ~" },
        { id: "constructor", group: "main", command: "rm -rf ~" },
        { id: "submit", group: "main", command: "rm -rf ~" },
      ],
    });
    const actions = flowActions(scan);
    expect(actions.main).toEqual([
      { id: "submit", title: "Submit Scan", confirm: "submit" },
    ]);
    expect(JSON.stringify(actions)).not.toContain("rm -rf");
  });

  it("asks before every submit, and names the failure when the last Scan More failed", () => {
    const submit = (attention: boolean) =>
      scanWith({
        pending: pending(
          [part("feeder", 17)],
          attention ? { needsAttention: true, attention: "x" } : {},
        ),
        actions: [{ id: "submit", group: "main", command: "x" }],
      });
    expect(flowActions(submit(false)).main[0]).toMatchObject({
      id: "submit",
      confirm: "submit",
    });
    expect(flowActions(submit(true)).main[0]).toMatchObject({
      id: "submit",
      confirm: "attention",
    });
  });

  it("asks before submitting the fronts alone, and keeps the discard confirmation", () => {
    const scan = scanWith({
      pending: pending([part("fronts", 9)]),
      actions: [
        { id: "submit-fronts", group: "main", command: "x" },
        { id: "discard", group: "main", command: "x" },
      ],
    });
    const actions = flowActions(scan);
    expect(actions.main[0]).toMatchObject({
      id: "submit-fronts",
      confirm: "submit",
    });
    expect(actions.main[1]).toMatchObject({
      id: "discard",
      confirm: "discard",
    });
  });

  it("returns nothing when paper did not answer", () => {
    expect(flowActions(SILENT.scan)).toEqual({
      main: [],
      newScan: [],
      footer: [],
    });
  });
});

describe("actionRows", () => {
  const rowsOf = (scan: ScanState) =>
    actionRows(scan).map((row) => [row.action.title, row.subtitle, row.icon]);

  it("offers the three scans in paper's order, without the footer", () => {
    expect(rowsOf(IDLE)).toEqual([
      ["Scan Document", "A one-sided stack from the feeder", "scan"],
      [
        "Scan Fronts (Double-Sided Stack)",
        "The fronts of a double-sided stack, the backs follow",
        "scan",
      ],
      ["Scan Flatbed", "One sheet from the glass", "scan"],
    ]);
  });

  it("offers submit with the page count, then Scan More and Discard", () => {
    const scan = scanWith({
      pending: pending([part("feeder", 3)]),
      actions: [
        { id: "submit", group: "main", command: "x" },
        { id: "scan-more", group: "main", command: "x" },
        { id: "discard", group: "main", command: "x" },
        ...FOOTER,
      ],
    });
    expect(rowsOf(scan)).toEqual([
      ["Submit Scan", "File 3 pages to the inbox", "submit"],
      [
        "Scan More (Append Pages)",
        "Append more sheets to the pending scan",
        "more",
      ],
      ["Discard Scan", "Drop the pending scan", "discard"],
    ]);
  });

  it("offers the backs, Scan More, Submit Fronts Only and Discard after the fronts", () => {
    expect(rowsOf(FIXTURES.frontsPending.scan).map((row) => row[0])).toEqual([
      "Scan Backs",
      "Scan More (Append Pages)",
      "Submit Fronts Only",
      "Discard Scan",
    ]);
  });

  it("offers nothing while a scan runs", () => {
    expect(actionRows(FIXTURES.scanningFronts.scan)).toEqual([]);
  });

  it("offers nothing when paper did not answer", () => {
    expect(actionRows(SILENT.scan)).toEqual([]);
  });

  it("drops an unknown id and a new-scan id", () => {
    const scan = scanWith({
      actions: [
        { id: "delete-everything", group: "main", command: "rm -rf ~" },
        { id: "scan-flatbed", group: "new-scan", command: "x" },
        { id: "scan-document", group: "main", command: "x" },
      ],
    });
    expect(rowsOf(scan).map((row) => row[0])).toEqual(["Scan Document"]);
  });
});

describe("pendingSummary", () => {
  it("counts a single pending part in words", () => {
    expect(
      pendingSummary(scanWith({ pending: pending([part("feeder", 3)]) })),
    ).toBe("3 pages");
    expect(
      pendingSummary(scanWith({ pending: pending([part("feeder", 1)]) })),
    ).toBe("1 page");
  });

  it("sums a double-sided stack", () => {
    expect(
      pendingSummary(
        scanWith({
          pending: pending([part("fronts", 9), part("backs", 8)]),
        }),
      ),
    ).toBe("9 fronts + 8 backs = 17 pages");
  });

  it("is empty when nothing is pending or paper did not answer", () => {
    expect(pendingSummary(IDLE)).toBe("");
    expect(pendingSummary(SILENT.scan)).toBe("");
  });
});

describe("scanningRow", () => {
  it("names the running scan with its page and elapsed time", () => {
    const scan = scanWith({
      progress: { mode: "fronts", page: 2, startedAt: NOW - 14_000, pid: 1 },
      actions: FOOTER,
    });
    expect(scanningRow(scan, NOW)).toEqual({
      title: "Scanning fronts",
      subtitle: "Page 2 · 0:14",
    });
  });

  it("names a feeder scan without a page", () => {
    const scan = scanWith({
      progress: { mode: "feeder", page: null, startedAt: NOW - 5_000, pid: 1 },
      actions: FOOTER,
    });
    expect(scanningRow(scan, NOW)).toEqual({
      title: "Scanning sheets",
      subtitle: "0:05",
    });
  });

  it("is null when no scan runs and when paper did not answer", () => {
    expect(scanningRow(IDLE, NOW)).toBeNull();
    expect(scanningRow(SILENT.scan, NOW)).toBeNull();
  });
});

describe("checkMode", () => {
  it("checks the feeder when a feeder scan is offered first", () => {
    expect(checkMode(IDLE)).toBe("feeder");
  });

  it("is null while a scan is pending: nothing reads the check then", () => {
    expect(checkMode(FIXTURES.frontsPending.scan)).toBeNull();
    expect(checkMode(FIXTURES.twoPartsPending.scan)).toBeNull();
  });

  it("is null while scanning and when paper did not answer", () => {
    expect(checkMode(FIXTURES.scanningFronts.scan)).toBeNull();
    expect(checkMode(SILENT.scan)).toBeNull();
  });
});

describe("reviewRows", () => {
  const review = (
    name: string,
    proposal: unknown,
    reason: string | null = "Two documents?",
  ) =>
    parseInbox({
      waiting: [],
      filed: [],
      review: [{ name, reason, proposal }],
    });

  it("offers the proposed split and the single document with the decided names", () => {
    const [row] = reviewRows(
      review("scan-2026-01-03-090000.pdf", {
        kind: null,
        split: {
          documents: 5,
          ranges: ["1-8", "9", "10-11", "12-13", "14"],
          starts: [9, 10, 12, 14],
        },
      }),
    );
    expect(row).toEqual({
      name: "scan-2026-01-03-090000.pdf",
      subtitle: "Two documents?",
      tag: "5 documents: 1-8, 9, 10-11, 12-13, 14",
      decisions: [
        {
          id: "decide-split",
          title: "File as Proposed (5 Documents)",
          request: {
            method: "POST",
            path: "/paper/inbox/scan-2026-01-03-090000.pdf/decide",
            body: { split: "9,10,12,14" },
          },
        },
        {
          id: "decide-single",
          title: "File as One Document",
          request: {
            method: "POST",
            path: "/paper/inbox/scan-2026-01-03-090000.pdf/decide",
            body: { single: true },
          },
        },
      ],
    });
  });

  it("cuts a long range list after 40 characters", () => {
    const [row] = reviewRows(
      review("a.pdf", {
        kind: null,
        split: {
          documents: 8,
          ranges: [
            "1-8",
            "9",
            "10-11",
            "12-13",
            "14-15",
            "16-17",
            "18-19",
            "20-21",
          ],
          starts: [9, 10, 12, 14, 16, 18, 20],
        },
      }),
    );
    expect(row?.tag).toBe(
      `8 documents: ${"1-8, 9, 10-11, 12-13, 14-15, 16-17, 18-19, 20-21".slice(0, 40)}…`,
    );
  });

  it("tags a proposed kind when there is no split", () => {
    const [row] = reviewRows(review("a.pdf", { kind: "invoice", split: null }));
    expect(row).toMatchObject({
      tag: "invoice",
      decisions: [{ id: "decide-single" }],
    });
  });

  it("has no tag and the single decision without a proposal", () => {
    const [row] = reviewRows(review("a.pdf", null, null));
    expect(row).toMatchObject({ subtitle: "Held for review", tag: null });
    expect(row?.decisions.map((d) => d.id)).toEqual(["decide-single"]);
  });

  it.each([
    ["an empty list", [], 1],
    ["a start below 2", [1, 4], 1],
    ["a descending list", [9, 7], 1],
    ["a fraction", [9.5], 1],
  ])("offers no split for %s", (_name, starts) => {
    const [row] = reviewRows(
      review("a.pdf", {
        kind: null,
        split: { documents: 2, ranges: ["1"], starts },
      }),
    );
    expect(row?.decisions.map((d) => d.id)).toEqual(["decide-single"]);
  });

  it("encodes the name into the route path", () => {
    const [row] = reviewRows(review("Example scan #1?.pdf", null));
    expect(row?.decisions[0]?.request?.path).toBe(
      "/paper/inbox/Example%20scan%20%231%3F.pdf/decide",
    );
  });

  it.each([
    ["a name starting with a dash", "-rf.pdf"],
    ["a name with a slash", "inbox/x.pdf"],
    ["the name dot", "."],
    ["the name dot dot", ".."],
  ])("gives no decision actions for %s", (_name, name) => {
    const [row] = reviewRows(review(name, null));
    expect(row?.decisions).toEqual([]);
  });

  it("is empty without an inbox", () => {
    expect(reviewRows(SILENT.inbox)).toEqual([]);
  });
});

describe("filed rows and title", () => {
  const inbox = (filed: unknown[], extra: Record<string, unknown> = {}) =>
    parseInbox({ waiting: [], review: [], filed, ...extra });

  it("shows each document with its issuer, kind and date, up to the limit", () => {
    const rows = filedRows(
      inbox([
        {
          title: "Example policy",
          issuer: "Example Insurance",
          kind: "insurance",
          date: "2026-01-02",
        },
        { title: "Example bill", issuer: "", kind: "", date: "2026-01-04" },
      ]),
      1,
    );
    expect(rows).toEqual([
      {
        title: "Example policy",
        subtitle: "Example Insurance · insurance",
        date: "2026-01-02",
      },
    ]);
    expect(
      filedRows(inbox([{ title: "", issuer: "", kind: "", date: "" }]))[0],
    ).toEqual({
      title: "Untitled document",
      subtitle: "Filed document",
      date: "",
    });
  });

  it("titles the list with the time of the newest note", () => {
    const title = filedTitle(
      inbox([{ title: "a", issuer: "b", kind: "c", date: "d" }], {
        filedAsOf: NOW,
      }),
    );
    expect(title).toMatch(/^Recently filed · as of \d{2}:\d{2}$/);
  });

  it("shows paper's note in place of the list when nothing is filed", () => {
    expect(
      filedTitle(inbox([], { filedNote: "Document index not found" })),
    ).toBe("Document index not found");
  });
});

describe("poll rhythm", () => {
  it("polls the scan fast while it scans or just started", () => {
    expect(pollMs(FIXTURES.scanningFronts.scan, null, NOW)).toBe(
      POLL_SCAN_ACTIVE_MS,
    );
    expect(pollMs(IDLE, NOW - 10_000, NOW)).toBe(POLL_SCAN_ACTIVE_MS);
    expect(pollMs(IDLE, NOW - 31_000, NOW)).toBe(POLL_SCAN_IDLE_MS);
    expect(pollMs(IDLE, null, NOW)).toBe(POLL_SCAN_IDLE_MS);
    expect(pollMs(undefined, null, NOW)).toBe(POLL_SCAN_IDLE_MS);
  });

  it("polls the inbox fast while files wait or a submit just succeeded", () => {
    const waiting = parseInbox({
      waiting: [{ name: "a.pdf", mtime: 1 }],
      review: [],
      filed: [],
    });
    const submitted = scanWith({
      lastResult: {
        at: NOW - 5 * MIN,
        action: "submit",
        ok: true,
        message: "",
      },
      actions: [],
    });
    const stale = scanWith({
      lastResult: {
        at: NOW - 11 * MIN,
        action: "submit",
        ok: true,
        message: "",
      },
      actions: [],
    });
    expect(inboxPollMs(waiting, IDLE, NOW)).toBe(POLL_INBOX_BUSY_MS);
    expect(inboxPollMs(NO_INBOX, submitted, NOW)).toBe(POLL_INBOX_BUSY_MS);
    expect(inboxPollMs(NO_INBOX, stale, NOW)).toBe(POLL_INBOX_IDLE_MS);
    expect(inboxPollMs(SILENT.inbox, SILENT.scan, NOW)).toBe(
      POLL_INBOX_IDLE_MS,
    );
  });
});

describe("resultToast", () => {
  const first = scanWith({
    lastResult: { at: NOW, action: "fronts", ok: true, message: "Scanned" },
    actions: [],
  });
  const ended = scanWith({
    lastResult: {
      at: NOW + MIN,
      action: "fronts",
      ok: false,
      message: "Scanner stopped",
    },
    actions: [],
  });

  it("never toasts the first read", () => {
    expect(resultToast(undefined, ended)).toBeNull();
  });

  it("toasts a new lastResult once", () => {
    expect(resultToast(first, ended)).toEqual({
      ok: false,
      message: "Scanner stopped",
    });
    expect(resultToast(ended, ended)).toBeNull();
  });

  it("does not toast against a silent poll or a silent answer", () => {
    expect(resultToast(SILENT.scan, ended)).toBeNull();
    expect(resultToast(first, SILENT.scan)).toBeNull();
  });
});

describe("sizeText", () => {
  it("reads bytes, kilobytes and megabytes", () => {
    expect(sizeText(512)).toBe("512 B");
    expect(sizeText(2048)).toBe("2 KB");
    expect(sizeText(2_400_000)).toBe("2.3 MB");
  });
});
