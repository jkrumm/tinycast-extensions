// The Scan view's pure parts: the journey (the steps and their state), the
// headline, the allowed actions, the review decisions, the poll rhythm, the
// toast and the hub tile. No @raycast/api here, so the rules are unit-tested.
// paper decides what the flow allows; this file words it and maps each action
// id to its own call. An action's `command` string from paper is never run.

import type { ScanMode } from "../paper/actions";
import type {
  ActionGroup,
  InboxState,
  ReviewProposal,
  ScanCheck,
  ScanOk,
  ScanPart,
  ScanProgress,
  ScanState,
} from "./parse";

export const POLL_SCAN_ACTIVE_MS = 2000;
export const POLL_SCAN_IDLE_MS = 5000;
export const POLL_INBOX_BUSY_MS = 10_000;
export const POLL_INBOX_IDLE_MS = 30_000;
const JUST_STARTED_MS = 30_000;
const RECENT_SUBMIT_MS = 10 * 60_000;
const FILED_WINDOW_MS = 15 * 60_000;
const SPLIT_TAG_LIMIT = 40;
const MAX_SPLIT_STARTS = 50;
const FILED_LIMIT = 8;

// A review decision's call: one of Argo's document routes, never a paper verb.
export interface DecideRequest {
  method: "POST";
  path: string;
  body: { single: true } | { split: string };
}

// A flow action runs paper (`args`); a decision carries a `request`.
export type ViewAction = {
  id: string;
  title: string;
  confirm?: "discard" | "attention" | "submit";
} & (
  { args: string[]; request?: never } | { args?: never; request: DecideRequest }
);

// Ids paper may offer, each with the one call the view makes for it.
const SCAN_MODE_BY_ID = new Map<string, ScanMode>([
  ["scan-document", "feeder"],
  ["scan-fronts", "fronts"],
  ["scan-flatbed", "flatbed"],
  ["scan-backs", "backs"],
  ["scan-more", "more"],
]);

const scanArgs = (mode: ScanMode): string[] => [
  "scan",
  "start",
  "--mode",
  mode,
];

const ALLOWED = new Map<
  string,
  { title: string; args: string[]; confirm?: "discard" }
>([
  ["scan-document", { title: "Scan Document", args: scanArgs("feeder") }],
  [
    "scan-fronts",
    { title: "Scan Fronts (Double-Sided Stack)", args: scanArgs("fronts") },
  ],
  ["scan-flatbed", { title: "Scan Flatbed", args: scanArgs("flatbed") }],
  ["scan-backs", { title: "Scan Backs", args: scanArgs("backs") }],
  ["scan-more", { title: "Scan More (Append Pages)", args: scanArgs("more") }],
  ["submit", { title: "Submit Scan", args: ["scan", "submit"] }],
  ["submit-fronts", { title: "Submit Fronts Only", args: ["scan", "submit"] }],
  [
    "discard",
    { title: "Discard Scan", args: ["scan", "discard"], confirm: "discard" },
  ],
  [
    "open-log",
    { title: "Open Scan Log", args: ["scan", "log", "--lines", "60"] },
  ],
  ["refresh", { title: "Refresh", args: ["scan", "status"] }],
]);

export function scanModeOf(id: string): ScanMode | null {
  return SCAN_MODE_BY_ID.get(id) ?? null;
}

export function isScanning(scan: ScanOk): boolean {
  return scan.progress !== null || scan.pending?.scanning === true;
}

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

const pagesOf = (parts: ScanPart[]): number =>
  parts.reduce((sum, part) => sum + part.pages, 0);

// "0:42", the time since the scan started.
export function elapsedText(
  startedAt: number | null,
  nowMs: number,
): string | null {
  if (startedAt === null) return null;
  const seconds = Math.max(0, Math.floor((nowMs - startedAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function progressText(progress: ScanProgress, nowMs: number): string {
  const words = [
    progress.page === null ? null : `Page ${progress.page}`,
    elapsedText(progress.startedAt, nowMs),
  ].filter((word): word is string => word !== null);
  return words.length > 0 ? words.join(" · ") : "Scanning";
}

// "3 pages", or "9 fronts + 8 backs = 17 pages" for a double-sided stack.
function pageCountText(parts: ScanPart[]): string {
  const total = plural(pagesOf(parts), "page", "pages");
  const [first, second] = parts;
  if (parts.length === 2 && first && second) {
    return `${first.pages} fronts + ${second.pages} backs = ${total}`;
  }
  return total;
}

function countText(parts: ScanPart[]): string {
  const count = pageCountText(parts);
  return parts.length === 2
    ? count
    : `${count}: count the sheets, then Submit Scan`;
}

// The pending scan's page count for the Submit confirmation; "" when none.
export function pendingSummary(scan: ScanState): string {
  if (!scan.ok) return "";
  const parts = scan.pending?.parts ?? [];
  return parts.length === 0 ? "" : pageCountText(parts);
}

// A running scan belongs to the backs: a backs scan, or a Scan More while both
// parts are pending (it appends to the part scanned last).
const runningBacks = (scan: ScanOk): boolean => {
  const mode = scan.progress?.mode ?? null;
  return (
    mode === "backs" ||
    (mode === "more" && (scan.pending?.parts.length ?? 0) === 2)
  );
};

// The first pending part is the fronts and nothing else waits: the backs come next.
const awaitingBacks = (scan: ScanOk): boolean => {
  const parts = scan.pending?.parts ?? [];
  return !isScanning(scan) && parts.length === 1 && parts[0]?.mode === "fronts";
};

export type StepId = "load" | "scan" | "backs" | "submit" | "filing";
export type StepState = "done" | "current" | "todo" | "failed";

export interface Step {
  id: StepId;
  title: string;
  subtitle: string;
  state: StepState;
  tag?: string;
}

const step = (
  id: StepId,
  title: string,
  subtitle: string,
  state: StepState,
  tag?: string,
): Step =>
  tag === undefined
    ? { id, title, subtitle, state }
    : { id, title, subtitle, state, tag };

function loadStep(scan: ScanOk, check: ScanCheck | null): Step {
  const title = "Load the paper";
  if (isScanning(scan) || scan.pending) {
    return step("load", title, "Paper is loaded", "done");
  }
  if (check === null)
    return step("load", title, "Checking the scanner…", "current");
  if (check.ok) return step("load", title, "Paper is in the feeder", "done");
  if (check.feeder === "ScannerAdfEmpty") {
    return step(
      "load",
      title,
      "Put the stack in the feeder, or one sheet on the glass",
      "current",
    );
  }
  return step("load", title, check.message, "failed");
}

function scanStep(scan: ScanOk, nowMs: number): Step {
  const parts = scan.pending?.parts ?? [];
  const runningMode = scan.progress?.mode ?? null;
  const title =
    runningMode === "fronts" || parts[0]?.mode === "fronts"
      ? "Scan the fronts"
      : "Scan";
  if (isScanning(scan) && !runningBacks(scan)) {
    const subtitle = scan.progress
      ? progressText(scan.progress, nowMs)
      : "Scanning";
    return step("scan", title, subtitle, "current");
  }
  const first = parts[0];
  if (first) {
    return step(
      "scan",
      title,
      "Scanned",
      "done",
      plural(first.pages, "page", "pages"),
    );
  }
  return step("scan", title, "Scan the sheets in the feeder", "todo");
}

function backsStep(scan: ScanOk, nowMs: number): Step {
  const title = "Turn the stack, scan the backs";
  const parts = scan.pending?.parts ?? [];
  const first = parts[0];
  const second = parts[1];
  if (isScanning(scan) && scan.progress && runningBacks(scan)) {
    return step("backs", title, progressText(scan.progress, nowMs), "current");
  }
  if (first && second) {
    const subtitle =
      first.pages === second.pages
        ? "Backs match the fronts"
        : `fronts had ${first.pages}`;
    return step(
      "backs",
      title,
      subtitle,
      "done",
      plural(second.pages, "page", "pages"),
    );
  }
  if (awaitingBacks(scan)) {
    return step(
      "backs",
      title,
      "Turn the stack over and put it back in the feeder",
      "current",
    );
  }
  return step("backs", title, "Scan the backs after the fronts", "todo");
}

function submitStep(scan: ScanOk): Step {
  const title = "Count the pages, submit";
  const parts = scan.pending?.parts ?? [];
  const pending = parts.length > 0 && !isScanning(scan);
  if (pending && scan.pending?.needsAttention) {
    const reason = scan.pending.attention ?? "see the scan log";
    return step("submit", title, `Last batch failed: ${reason}`, "failed");
  }
  if (pending && !awaitingBacks(scan)) {
    return step("submit", title, countText(parts), "current");
  }
  return step(
    "submit",
    title,
    "After the last sheet, count the pages and submit",
    "todo",
  );
}

// Whether the last action was a submit that succeeded within `windowMs`.
function recentSubmit(
  scan: ScanState | undefined,
  nowMs: number,
  windowMs: number,
): boolean {
  const last = scan?.ok ? scan.lastResult : null;
  return (
    last !== null &&
    last.action === "submit" &&
    last.ok &&
    last.at !== null &&
    nowMs - last.at < windowMs
  );
}

function filingStep(
  scan: ScanOk,
  inbox: InboxState | undefined,
  nowMs: number,
): Step {
  const title = "Filing";
  const waiting = inbox?.ok ? inbox.waiting.length : 0;
  if (waiting > 0) {
    return step(
      "filing",
      title,
      `${plural(waiting, "file", "files")} in the inbox, the pipeline runs every 5 minutes`,
      "current",
    );
  }
  if (recentSubmit(scan, nowMs, FILED_WINDOW_MS)) {
    return step("filing", title, "Picked up by the pipeline", "done");
  }
  return step(
    "filing",
    title,
    "After Submit the pipeline files it within about 5 minutes",
    "todo",
  );
}

// The scan journey as steps. Nothing when paper did not answer: the view shows
// its failure row instead.
export function journey(
  scan: ScanState,
  check: ScanCheck | null,
  inbox: InboxState | undefined,
  nowMs: number,
): Step[] {
  if (!scan.ok) return [];
  const runningMode = scan.progress?.mode ?? null;
  const doubleSided =
    scan.pending?.parts[0]?.mode === "fronts" ||
    runningMode === "fronts" ||
    runningMode === "backs";
  return [
    loadStep(scan, check),
    scanStep(scan, nowMs),
    ...(doubleSided ? [backsStep(scan, nowMs)] : []),
    submitStep(scan),
    filingStep(scan, inbox, nowMs),
  ];
}

const MODE_WORD = new Map<string, string>([
  ["feeder", "sheets"],
  ["fronts", "fronts"],
  ["backs", "backs"],
  ["flatbed", "glass"],
  ["more", "more sheets"],
]);

const scanningHead = (progress: ScanProgress): string => {
  const word = MODE_WORD.get(progress.mode) ?? progress.mode;
  return word ? `Scanning ${word}` : "Scanning";
};

// The one line under the section title.
export function headline(scan: ScanState, check: ScanCheck | null): string {
  if (!scan.ok) return scan.message;
  const progress = scan.progress;
  if (isScanning(scan)) {
    if (!progress) return "Scanning";
    const head = scanningHead(progress);
    return progress.page === null ? head : `${head} · page ${progress.page}`;
  }
  const parts = scan.pending?.parts ?? [];
  if (scan.pending?.needsAttention) return "Last batch failed";
  if (awaitingBacks(scan)) {
    return `${parts[0]?.pages ?? 0} fronts scanned, backs next`;
  }
  if (parts.length > 0)
    return `${plural(pagesOf(parts), "page", "pages")} waiting for Submit`;
  if (check && !check.ok && check.feeder === "ScannerAdfEmpty")
    return "Feeder is empty";
  if (check && !check.ok) return check.message;
  return "Ready";
}

// The row shown while a scan runs: the headline's wording without the page.
export function scanningRow(
  scan: ScanState,
  nowMs: number,
): { title: string; subtitle: string } | null {
  if (!scan.ok || !isScanning(scan)) return null;
  const progress = scan.progress;
  if (!progress) return { title: "Scanning", subtitle: "" };
  return {
    title: scanningHead(progress),
    subtitle: progressText(progress, nowMs),
  };
}

// The hub tile: at most 18 characters.
export function tileStatus(scan: ScanState): string {
  if (!scan.ok) return "Not reachable";
  if (isScanning(scan)) {
    const page = scan.progress?.page;
    return page === null || page === undefined
      ? "Scanning"
      : `Scanning p. ${page}`;
  }
  if (scan.pending?.needsAttention) return "Batch failed";
  const parts = scan.pending?.parts ?? [];
  if (parts.length > 0)
    return `${plural(pagesOf(parts), "page", "pages")} pending`;
  return "Ready";
}

// The scan mode of the first action that starts a scan: the check runs for it.
// Null while scanning, or when the flow offers no scan.
export function checkMode(scan: ScanState): ScanMode | null {
  if (!scan.ok || isScanning(scan)) return null;
  const actions = flowActions(scan);
  const ordered = [actions.primary, ...actions.main].filter(
    (action): action is ViewAction => action !== undefined,
  );
  const modes = ordered.flatMap((action) => {
    const mode = scanModeOf(action.id);
    return mode ? [mode] : [];
  });
  return modes[0] ?? null;
}

export interface FlowActions {
  primary?: ViewAction;
  main: ViewAction[];
  newScan: ViewAction[];
  footer: ViewAction[];
}

function viewAction(id: string, attention: boolean): ViewAction | null {
  const entry = ALLOWED.get(id);
  if (!entry) return null;
  const submits = id === "submit" || id === "submit-fronts";
  const confirm = submits
    ? attention
      ? "attention"
      : "submit"
    : entry.confirm;
  return {
    id,
    title: entry.title,
    args: entry.args,
    ...(confirm ? { confirm } : {}),
  };
}

// The actions paper allows, by group. An id outside the allowlist is dropped.
// Every submit asks first, with the page count; after a failed Scan More the
// question names the failure and the view passes --force.
export function flowActions(scan: ScanState): FlowActions {
  if (!scan.ok) return { main: [], newScan: [], footer: [] };
  const attention = scan.pending?.needsAttention === true;
  const byGroup = (group: ActionGroup): ViewAction[] =>
    scan.actions.flatMap((action) => {
      if (action.group !== group) return [];
      const view = viewAction(action.id, attention);
      return view ? [view] : [];
    });
  const main = byGroup("main");
  return {
    primary: main[0],
    main: main.slice(1),
    newScan: byGroup("new-scan"),
    footer: byGroup("footer"),
  };
}

export interface ActionRow {
  action: ViewAction;
  subtitle: string;
  icon: "scan" | "more" | "submit" | "discard";
}

// What each main action says on its row. An id without an entry gets no row.
const ROW_TEXT = new Map<
  string,
  { icon: ActionRow["icon"]; subtitle: (summary: string) => string }
>([
  [
    "scan-document",
    { icon: "scan", subtitle: () => "A one-sided stack from the feeder" },
  ],
  [
    "scan-fronts",
    {
      icon: "scan",
      subtitle: () => "The fronts of a double-sided stack, the backs follow",
    },
  ],
  [
    "scan-flatbed",
    { icon: "scan", subtitle: () => "One sheet from the glass" },
  ],
  [
    "scan-backs",
    { icon: "scan", subtitle: () => "The turned stack from the feeder" },
  ],
  [
    "scan-more",
    {
      icon: "more",
      subtitle: () => "Append more sheets to the pending scan",
    },
  ],
  [
    "submit",
    { icon: "submit", subtitle: (summary) => `File ${summary} to the inbox` },
  ],
  [
    "submit-fronts",
    { icon: "submit", subtitle: () => "File the fronts without backs" },
  ],
  ["discard", { icon: "discard", subtitle: () => "Drop the pending scan" }],
]);

// The main actions as rows, the primary first. Nothing while a scan runs or
// when paper did not answer: the running row stands for the scan instead.
export function actionRows(scan: ScanState): ActionRow[] {
  if (!scan.ok || isScanning(scan)) return [];
  const summary = pendingSummary(scan);
  const flow = flowActions(scan);
  return [flow.primary, ...flow.main].flatMap((action) => {
    if (!action) return [];
    const text = ROW_TEXT.get(action.id);
    return text
      ? [{ action, subtitle: text.subtitle(summary), icon: text.icon }]
      : [];
  });
}

// A decision names a file the inbox lists; a name that could read as a flag, or
// that has a path in it ("." and ".." too: the URL would resolve them), gets no
// decision at all.
export function decidable(name: string): boolean {
  return (
    name.length > 0 &&
    name !== "." &&
    name !== ".." &&
    !name.startsWith("-") &&
    !name.includes("/")
  );
}

function validStarts(starts: number[]): boolean {
  return (
    starts.length > 0 &&
    starts.length <= MAX_SPLIT_STARTS &&
    starts.every((start) => Number.isInteger(start) && start >= 2) &&
    starts.every(
      (start, index) => index === 0 || start > (starts[index - 1] ?? 0),
    )
  );
}

const cut = (text: string): string =>
  text.length > SPLIT_TAG_LIMIT ? `${text.slice(0, SPLIT_TAG_LIMIT)}…` : text;

function proposalTag(proposal: ReviewProposal | null): string | null {
  if (!proposal) return null;
  if (proposal.split) {
    const ranges = cut(proposal.split.ranges.join(", "));
    return `${plural(proposal.split.documents, "document", "documents")}: ${ranges}`;
  }
  return proposal.kind;
}

export interface ReviewRow {
  name: string;
  subtitle: string;
  tag: string | null;
  decisions: ViewAction[];
}

function decisionsFor(
  name: string,
  proposal: ReviewProposal | null,
): ViewAction[] {
  if (!decidable(name)) return [];
  const decide = (body: DecideRequest["body"]): DecideRequest => ({
    method: "POST",
    path: `/paper/inbox/${encodeURIComponent(name)}/decide`,
    body,
  });
  const split = proposal?.split ?? null;
  const proposed: ViewAction[] =
    split && validStarts(split.starts)
      ? [
          {
            id: "decide-split",
            title: `File as Proposed (${split.starts.length + 1} Documents)`,
            request: decide({ split: split.starts.join(",") }),
          },
        ]
      : [];
  return [
    ...proposed,
    {
      id: "decide-single",
      title: "File as One Document",
      request: decide({ single: true }),
    },
  ];
}

// The files held in review/, each with its reason and the decisions the route accepts.
export function reviewRows(inbox: InboxState | undefined): ReviewRow[] {
  if (!inbox?.ok) return [];
  return inbox.review.map((file) => ({
    name: file.name,
    subtitle: file.reason ?? "Held for review",
    tag: proposalTag(file.proposal),
    decisions: decisionsFor(file.name, file.proposal),
  }));
}

export interface FiledRow {
  title: string;
  subtitle: string;
  date: string;
}

export function filedRows(
  inbox: InboxState | undefined,
  limit = FILED_LIMIT,
): FiledRow[] {
  if (!inbox?.ok) return [];
  return inbox.filed.slice(0, limit).map((doc) => ({
    title: doc.title || "Untitled document",
    subtitle:
      [doc.issuer, doc.kind].filter((word) => word !== "").join(" · ") ||
      "Filed document",
    date: doc.date,
  }));
}

const hhmm = (epochMs: number): string => {
  const date = new Date(epochMs);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
};

// The filed list's section title; paper's note replaces it when the list is empty.
export function filedTitle(inbox: InboxState | undefined): string {
  if (!inbox?.ok) return "Recently filed";
  if (inbox.filed.length === 0 && inbox.filedNote) return inbox.filedNote;
  return inbox.filedAsOf === null
    ? "Recently filed"
    : `Recently filed · as of ${hhmm(inbox.filedAsOf)}`;
}

export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Fast while a scan runs or just started, relaxed otherwise.
export function pollMs(
  scan: ScanState | undefined,
  startedAtMs: number | null,
  nowMs: number,
): number {
  const scanning = scan?.ok === true && isScanning(scan);
  const justStarted =
    startedAtMs !== null && nowMs - startedAtMs < JUST_STARTED_MS;
  return scanning || justStarted ? POLL_SCAN_ACTIVE_MS : POLL_SCAN_IDLE_MS;
}

// Faster while files wait in the inbox or a submit just succeeded.
export function inboxPollMs(
  inbox: InboxState | undefined,
  scan: ScanState | undefined,
  nowMs: number,
): number {
  const waiting = inbox?.ok === true && inbox.waiting.length > 0;
  const submitted = recentSubmit(scan, nowMs, RECENT_SUBMIT_MS);
  return waiting || submitted ? POLL_INBOX_BUSY_MS : POLL_INBOX_IDLE_MS;
}

export interface ResultToast {
  ok: boolean;
  message: string;
}

// The result of the last action, toasted once when a poll sees a new one. The
// first read never toasts: it is the baseline.
export function resultToast(
  prev: ScanState | undefined,
  next: ScanState,
): ResultToast | null {
  if (prev === undefined || !prev.ok || !next.ok) return null;
  const result = next.lastResult;
  if (!result || result.at === (prev.lastResult?.at ?? null)) return null;
  return { ok: result.ok, message: result.message };
}
