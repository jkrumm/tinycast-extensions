// The impure half of the Scan view: every call that leaves the process. The
// component (`scanner.tsx`) and the hub tile only call these, so the e2e suites
// mock this one module. Where each call goes:
//   scan status, check, start, submit, discard and log (and every print call,
//   print/view-run.ts): the local `paper` binary, since the scanner and the CUPS
//   queue are this machine's hardware.
//   the inbox list and the review decisions: Argo's document routes
//   (`/paper/inbox`), through lib/argo.ts.
// Reads time out at 15 s, the paper verbs that change something at 60 s. A
// decision has no client timeout: filing a mail attachment takes minutes and the
// route has its own guard, so giving up early would report a failure that applied.

import { argoFetch } from "../lib/argo";
import { ScanMode, scanDiscard, scanStart, scanSubmit } from "../paper/actions";
import { PaperResult, parseResult } from "../paper/result";
import { runPaper } from "../paper/run";
import {
  InboxState,
  parseDecision,
  parseInbox,
  parseScanCheck,
  parseScanLog,
  parseScanState,
  routeError,
  ScanCheck,
  ScanLog,
  ScanState,
} from "./parse";
import { DecideRequest, scanModeOf, ViewAction } from "./view";

const READ_TIMEOUT_MS = 15_000;
const ACTION_TIMEOUT_MS = 60_000;

export async function loadScan(): Promise<ScanState> {
  return parseScanState(await runPaper(["scan", "status"], READ_TIMEOUT_MS));
}

export async function loadCheck(mode: ScanMode): Promise<ScanCheck> {
  return parseScanCheck(
    await runPaper(["scan", "check", "--mode", mode], READ_TIMEOUT_MS),
  );
}

export async function loadInbox(): Promise<InboxState> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
  try {
    return parseInbox(
      await argoFetch<unknown>("/paper/inbox", { signal: controller.signal }),
    );
  } catch (error) {
    return { ok: false, message: routeError(error) };
  } finally {
    clearTimeout(timer);
  }
}

async function decide(request: DecideRequest): Promise<PaperResult> {
  try {
    return parseDecision(
      await argoFetch<unknown>(request.path, {
        method: request.method,
        body: JSON.stringify(request.body),
      }),
    );
  } catch (error) {
    return { ok: false, message: routeError(error) };
  }
}

export async function loadLog(): Promise<ScanLog> {
  return parseScanLog(
    await runPaper(["scan", "log", "--lines", "60"], READ_TIMEOUT_MS),
  );
}

export async function runAction(
  args: string[],
  timeoutMs: number,
): Promise<PaperResult> {
  return parseResult(await runPaper(args, timeoutMs));
}

// One allowlisted action, through the call it names. A review decision sends its
// request to Argo; the scan verbs go through paper/actions.
export async function runFlowAction(action: ViewAction): Promise<PaperResult> {
  if (action.request) return decide(action.request);
  const mode = scanModeOf(action.id);
  if (mode) return scanStart(mode, runPaper);
  if (action.id === "submit" || action.id === "submit-fronts") {
    return scanSubmit(runPaper, { force: action.confirm === "attention" });
  }
  if (action.id === "discard") return scanDiscard(runPaper);
  return runAction(action.args, ACTION_TIMEOUT_MS);
}
