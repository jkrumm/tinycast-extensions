// The scan view's data, read back defensively. Pure. `paper scan status`, `paper
// scan check` and `paper scan log` print JSON lines; the inbox list and the
// review decisions are Argo's document routes (`/paper/inbox`). The scan flow and
// the inbox live in paper; this file only types what the view shows. A failure
// carries the source's message; a malformed field falls back, never throws.

import { PAPER_SILENT, parseJsonLine, PaperResult } from "../paper/result";

type Fields = Record<string, unknown>;

export interface ScanPart {
  mode: string;
  fileName: string;
  pages: number;
  at: number | null;
}

export interface ScanPending {
  parts: ScanPart[];
  scanning: boolean;
  needsAttention: boolean;
  attention: string | null;
}

export interface ScanProgress {
  mode: string;
  page: number | null;
  startedAt: number | null;
}

export interface ScanResult {
  at: number | null;
  action: string;
  ok: boolean;
  message: string;
}

export const ACTION_GROUPS = ["main", "new-scan", "footer"] as const;
export type ActionGroup = (typeof ACTION_GROUPS)[number];

// Only the id and the group are kept. The `command` string paper prints is
// never executed: the view maps the id to its own allowlisted call.
export interface ScanAction {
  id: string;
  group: ActionGroup;
}

export interface ScanOk {
  ok: true;
  pending: ScanPending | null;
  progress: ScanProgress | null;
  lastResult: ScanResult | null;
  actions: ScanAction[];
}

export type ScanState = ScanOk | { ok: false; message: string };

export interface ScanCheck {
  ok: boolean;
  message: string;
  mode: string | null;
  scanner: string | null;
  feeder: string | null;
}

// `size` is null when Argo's inbox route does not send it.
export interface InboxFile {
  name: string;
  size: number | null;
}

export interface ReviewSplit {
  documents: number;
  ranges: string[];
  starts: number[];
}

export interface ReviewProposal {
  kind: string | null;
  split: ReviewSplit | null;
}

export interface ReviewFile {
  name: string;
  reason: string | null;
  proposal: ReviewProposal | null;
}

export interface FiledDoc {
  title: string;
  issuer: string;
  kind: string;
  date: string;
}

export interface InboxOk {
  ok: true;
  waiting: InboxFile[];
  review: ReviewFile[];
  filed: FiledDoc[];
  filedAsOf: number | null;
  filedNote: string | null;
}

export type InboxState = InboxOk | { ok: false; message: string };

export type ScanLog =
  { ok: true; lines: string[] } | { ok: false; message: string };

const isFields = (value: unknown): value is Fields =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const finite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const flag = (value: unknown): boolean => value === true;
const texts = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
const numbers = (value: unknown): number[] =>
  Array.isArray(value)
    ? value.filter((item): item is number => finite(item) !== null)
    : [];
const records = (value: unknown): Fields[] =>
  Array.isArray(value) ? value.filter(isFields) : [];

// paper's failure message, or the silent one when there is none.
function failure(value: Fields | null): string {
  return text(value?.message) || PAPER_SILENT;
}

const isActionGroup = (value: unknown): value is ActionGroup =>
  (ACTION_GROUPS as readonly unknown[]).includes(value);

function parsePart(raw: Fields): ScanPart {
  return {
    mode: text(raw.mode),
    fileName: text(raw.fileName),
    pages: finite(raw.pages) ?? 0,
    at: finite(raw.at),
  };
}

function parsePending(raw: unknown): ScanPending | null {
  if (!isFields(raw)) return null;
  const parts = records(raw.parts).map(parsePart);
  if (parts.length === 0) return null;
  return {
    parts,
    scanning: flag(raw.scanning),
    needsAttention: flag(raw.needsAttention),
    attention: text(raw.attention) || null,
  };
}

function parseProgress(raw: unknown): ScanProgress | null {
  if (!isFields(raw)) return null;
  return {
    mode: text(raw.mode),
    page: finite(raw.page),
    startedAt: finite(raw.startedAt),
  };
}

function parseLastResult(raw: unknown): ScanResult | null {
  if (!isFields(raw)) return null;
  return {
    at: finite(raw.at),
    action: text(raw.action),
    ok: flag(raw.ok),
    message: text(raw.message),
  };
}

function parseActions(raw: unknown): ScanAction[] {
  return records(raw).flatMap((item) => {
    const id = text(item.id);
    return id && isActionGroup(item.group) ? [{ id, group: item.group }] : [];
  });
}

// `paper scan status`: one JSON line. `ok:false` (or no line) is a failure.
export function parseScanState(stdout: string): ScanState {
  const value = parseJsonLine(stdout);
  if (value?.ok !== true) return { ok: false, message: failure(value) };
  return {
    ok: true,
    pending: parsePending(value.pending),
    progress: parseProgress(value.progress),
    lastResult: parseLastResult(value.lastResult),
    actions: parseActions(value.actions),
  };
}

// `paper scan check --mode <m>`: the verdict, with the scanner's own state
// when it answered. A failed check carries its message.
export function parseScanCheck(stdout: string): ScanCheck {
  const value = parseJsonLine(stdout);
  const ok = flag(value?.ok);
  return {
    ok,
    message: text(value?.message) || (ok ? "" : failure(value)),
    mode: text(value?.mode) || null,
    scanner: text(value?.scanner) || null,
    feeder: text(value?.feeder) || null,
  };
}

function parseSplit(raw: unknown): ReviewSplit | null {
  if (!isFields(raw)) return null;
  const documents = finite(raw.documents);
  if (documents === null) return null;
  return {
    documents,
    ranges: texts(raw.ranges),
    starts: numbers(raw.starts),
  };
}

function parseProposal(raw: unknown): ReviewProposal | null {
  if (!isFields(raw)) return null;
  return { kind: text(raw.kind) || null, split: parseSplit(raw.split) };
}

// A side file (`sideOf` set) belongs to a merged file: it is not a row.
function parseReview(raw: Fields): ReviewFile | null {
  const name = text(raw.name);
  if (!name || typeof raw.sideOf === "string") return null;
  return {
    name,
    reason: text(raw.reason) || null,
    proposal: parseProposal(raw.proposal),
  };
}

export const ARGO_SILENT = "Argo did not answer";
const ARGO_UNREADABLE = "Argo answered without an inbox";

// `argoFetch` throws `Error("<status>: <body>")` on an HTTP error, and the
// document routes answer `{error}`. A status without that text, a timeout and a
// failed connection still say something.
export function routeError(error: unknown): string {
  if (!(error instanceof Error)) return ARGO_SILENT;
  if (error.name === "AbortError") return ARGO_SILENT;
  const http = /^(\d{3}): ([\s\S]*)$/.exec(error.message);
  if (!http) return error.message || ARGO_SILENT;
  const [, status, raw = ""] = http;
  try {
    const body: unknown = JSON.parse(raw);
    if (isFields(body) && text(body.error)) return text(body.error);
  } catch {
    // not JSON: only the status is worth showing
  }
  return `Argo answered ${status}`;
}

// `GET /paper/inbox`: the route's body. The review rows drop the side files.
export function parseInbox(value: unknown): InboxState {
  if (!isFields(value) || !Array.isArray(value.review)) {
    return { ok: false, message: ARGO_UNREADABLE };
  }
  return {
    ok: true,
    waiting: records(value.waiting).flatMap((item) => {
      const name = text(item.name);
      return name ? [{ name, size: finite(item.size) }] : [];
    }),
    review: records(value.review).flatMap((item) => {
      const file = parseReview(item);
      return file ? [file] : [];
    }),
    filed: records(value.filed).map((item) => ({
      title: text(item.title),
      issuer: text(item.issuer),
      kind: text(item.kind),
      date: text(item.date),
    })),
    filedAsOf: finite(value.filedAsOf),
    filedNote: text(value.filedNote) || null,
  };
}

// `POST /paper/inbox/{name}/decide`: `{message, name}`, as the view's result.
export function parseDecision(value: unknown): PaperResult {
  const message = isFields(value) ? text(value.message) : "";
  return message
    ? { ok: true, message }
    : { ok: false, message: "Argo answered without a result" };
}

// `paper scan log --lines N`: the last lines of the scan log.
export function parseScanLog(stdout: string): ScanLog {
  const value = parseJsonLine(stdout);
  if (value?.ok !== true) return { ok: false, message: failure(value) };
  return { ok: true, lines: texts(value.lines) };
}
