// The impure half of the Scan view: every call into paper. The component
// (`scanner.tsx`) and the hub tile only call these, so the e2e suites mock this
// one module. Reads time out at 15 s, the verbs that change something at 60 s.

import { ScanMode, scanDiscard, scanStart, scanSubmit } from "../paper/actions";
import { PaperResult, parseResult } from "../paper/result";
import { runPaper } from "../paper/run";
import {
  InboxState,
  parseInbox,
  parseScanCheck,
  parseScanLog,
  parseScanState,
  ScanCheck,
  ScanLog,
  ScanState,
} from "./parse";
import { scanModeOf, ViewAction } from "./view";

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
  return parseInbox(await runPaper(["inbox", "list"], READ_TIMEOUT_MS));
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

// One allowlisted action, through the paper call it names. The scan verbs go
// through paper/actions; the review decisions run their own argument list.
export async function runFlowAction(action: ViewAction): Promise<PaperResult> {
  const mode = scanModeOf(action.id);
  if (mode) return scanStart(mode, runPaper);
  if (action.id === "submit" || action.id === "submit-fronts") {
    return scanSubmit(runPaper, { force: action.confirm === "attention" });
  }
  if (action.id === "discard") return scanDiscard(runPaper);
  return runAction(action.args, ACTION_TIMEOUT_MS);
}
