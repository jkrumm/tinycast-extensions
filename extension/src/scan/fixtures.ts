// Synthetic states of the Scan view, read through the real parsers so the
// fixtures keep the parse shape honest. Invented names only: no real issuer,
// person or document title ever enters this public repo.

import {
  InboxState,
  parseInbox,
  parseScanCheck,
  parseScanState,
  ScanCheck,
  ScanState,
} from "./parse";

export interface ScanFixture {
  scan: ScanState;
  check: ScanCheck | null;
  inbox: InboxState;
}

const NOW = Date.now();
const FEEDER_EMPTY = parseScanCheck(
  JSON.stringify({
    ok: false,
    message: "No paper in the feeder",
    mode: "feeder",
    scanner: "Idle",
    feeder: "ScannerAdfEmpty",
  }),
);
const EMPTY_INBOX = parseInbox(
  JSON.stringify({ ok: true, waiting: [], review: [], done: [], filed: [] }),
);

const IDLE_ACTIONS = [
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
  { id: "open-log", group: "footer", command: "paper scan log" },
  { id: "refresh", group: "footer", command: "paper scan status" },
];

const SCANNING_ACTIONS = [
  { id: "open-log", group: "footer", command: "paper scan log" },
  { id: "refresh", group: "footer", command: "paper scan status" },
];

const NEW_SCAN = [
  {
    id: "scan-document",
    group: "new-scan",
    command: "paper scan start --mode feeder",
  },
  {
    id: "scan-fronts",
    group: "new-scan",
    command: "paper scan start --mode fronts",
  },
  {
    id: "scan-flatbed",
    group: "new-scan",
    command: "paper scan start --mode flatbed",
  },
];

const FOOTER = [
  { id: "open-log", group: "footer", command: "paper scan log" },
  { id: "refresh", group: "footer", command: "paper scan status" },
];

// `paper scan status` as paper prints it: the pending scan, the progress, the
// last result and the allowed actions.
function scanLine(value: {
  pending?: unknown;
  progress?: unknown;
  lastResult?: unknown;
  actions: unknown[];
}): ScanState {
  return parseScanState(JSON.stringify({ ok: true, pending: null, ...value }));
}

const part = (mode: string, fileName: string, pages: number) => ({
  mode,
  fileName,
  pages,
  at: NOW - 120_000,
  pagePaths: [],
  thumbPaths: [],
  pdfPath: "",
});

const pending = (parts: unknown[], extra: Record<string, unknown> = {}) => ({
  parts,
  scanning: false,
  needsAttention: false,
  ...extra,
});

const idle: ScanFixture = {
  scan: scanLine({ actions: IDLE_ACTIONS }),
  check: FEEDER_EMPTY,
  inbox: EMPTY_INBOX,
};

const scanningFronts: ScanFixture = {
  scan: scanLine({
    pending: null,
    progress: { mode: "fronts", page: 3, startedAt: NOW - 42_000, pid: 4242 },
    actions: SCANNING_ACTIONS,
  }),
  check: null,
  inbox: EMPTY_INBOX,
};

const frontsPending: ScanFixture = {
  scan: scanLine({
    pending: pending([part("fronts", "scan-2026-01-02-101500-vorne.pdf", 9)]),
    actions: [
      {
        id: "scan-backs",
        group: "main",
        command: "paper scan start --mode backs",
      },
      {
        id: "scan-more",
        group: "main",
        command: "paper scan start --mode more",
      },
      { id: "submit-fronts", group: "main", command: "paper scan submit" },
      { id: "discard", group: "main", command: "paper scan discard" },
      ...FOOTER,
    ],
  }),
  check: null,
  inbox: EMPTY_INBOX,
};

const twoPartsPending: ScanFixture = {
  scan: scanLine({
    pending: pending([
      part("fronts", "scan-2026-01-02-101500-vorne.pdf", 9),
      part("backs", "scan-2026-01-02-101500-hinten.pdf", 8),
    ]),
    actions: [
      { id: "submit", group: "main", command: "paper scan submit" },
      {
        id: "scan-more",
        group: "main",
        command: "paper scan start --mode more",
      },
      { id: "discard", group: "main", command: "paper scan discard" },
      ...FOOTER,
    ],
  }),
  check: null,
  inbox: EMPTY_INBOX,
};

const attention: ScanFixture = {
  scan: scanLine({
    pending: pending([part("feeder", "scan-2026-01-02-120000.pdf", 17)], {
      needsAttention: true,
      attention: "Scan More: the added sheets were blank",
    }),
    actions: [
      { id: "submit", group: "main", command: "paper scan submit" },
      {
        id: "scan-more",
        group: "main",
        command: "paper scan start --mode more",
      },
      { id: "discard", group: "main", command: "paper scan discard" },
      ...NEW_SCAN,
      ...FOOTER,
    ],
  }),
  check: null,
  inbox: EMPTY_INBOX,
};

const reviewWaitingFiled: ScanFixture = {
  scan: scanLine({ actions: IDLE_ACTIONS }),
  check: FEEDER_EMPTY,
  inbox: parseInbox(
    JSON.stringify({
      ok: true,
      waiting: [
        {
          name: "scan-2026-01-02-101500.pdf",
          path: "/Example/Inbox/scan-2026-01-02-101500.pdf",
          size: 2_400_000,
          mtime: NOW - 60_000,
        },
      ],
      review: [
        {
          name: "scan-2026-01-03-090000.pdf",
          path: "/Example/Inbox/review/scan-2026-01-03-090000.pdf",
          mtime: NOW - 300_000,
          why: "Two documents in one scan?",
          reason: "Two documents in one scan?",
          proposal: {
            kind: "invoice",
            date: "2026-01-03",
            split: {
              documents: 5,
              ranges: ["1-8", "9", "10-11", "12-13", "14"],
              starts: [9, 10, 12, 14],
            },
          },
          sides: null,
          sideOf: null,
        },
        {
          name: "scan-2026-01-03-090000-hinten.pdf",
          path: "/Example/Inbox/review/scan-2026-01-03-090000-hinten.pdf",
          mtime: NOW - 300_000,
          why: null,
          reason: null,
          proposal: null,
          sides: null,
          sideOf: "scan-2026-01-03-090000.pdf",
        },
      ],
      done: [],
      filed: [
        {
          title: "Example Insurance policy 2026",
          issuer: "Example Insurance",
          kind: "insurance",
          date: "2026-01-02",
          tags: [],
          summary: "",
          exists: true,
          path: "/Example/Dokumente/insurance/policy-2026.pdf",
          notePath: "/Example/Brain/Areas/Documents/2026/policy-2026.md",
        },
        {
          title: "Example Utility bill January",
          issuer: "Example Utility",
          kind: "bill",
          date: "2026-01-04",
          tags: [],
          summary: "",
          exists: false,
          path: "/Example/Dokumente/bills/january.pdf",
          notePath: "/Example/Brain/Areas/Documents/2026/january.md",
        },
      ],
      filedAsOf: NOW - 3_600_000,
      filedNote: null,
    }),
  ),
};

export const FIXTURES = {
  idle,
  scanningFronts,
  frontsPending,
  twoPartsPending,
  attention,
  reviewWaitingFiled,
};

// paper printed nothing readable: the view shows one failure row.
export const SILENT: ScanFixture = {
  scan: parseScanState(""),
  check: null,
  inbox: parseInbox(""),
};
