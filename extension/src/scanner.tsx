import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Detail,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  open,
  showToast,
} from "@raycast/api";
import type { Image } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { documentsUrl } from "./lib/argo";
import type { PaperResult } from "./paper/result";
import type { ScanMode } from "./paper/actions";
import { InboxState, ScanCheck, ScanState } from "./scan/parse";
import {
  actionRows,
  ActionRow,
  checkMode,
  filedRows,
  filedTitle,
  flowActions,
  FlowActions,
  headline,
  inboxPollMs,
  journey,
  pendingSummary,
  pollMs,
  resultToast,
  reviewRows,
  ReviewRow,
  scanModeOf,
  scanningRow,
  sizeText,
  Step,
  StepState,
  ViewAction,
} from "./scan/view";
import {
  loadCheck,
  loadInbox,
  loadLog,
  loadScan,
  runFlowAction,
} from "./scan/view-run";

const NOOP = (): void => undefined;
type Run = (action: ViewAction) => () => Promise<void>;
const NO_FLOW: FlowActions = { main: [], newScan: [], footer: [] };

const checkFor = (mode: ScanMode | null): Promise<ScanCheck | null> =>
  mode ? loadCheck(mode) : Promise.resolve(null);

// One toast that starts as "sending" and ends with paper's message.
async function runWithToast(
  title: string,
  action: () => Promise<PaperResult>,
): Promise<void> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  const result = await action();
  toast.style = result.ok ? Toast.Style.Success : Toast.Style.Failure;
  toast.title = result.message;
}

// Every submit asks first, with the page count; discard and a submit over a
// failed Scan More ask too. The rest run at once.
async function confirmed(
  action: ViewAction,
  summary: string,
): Promise<boolean> {
  if (action.confirm === "discard") {
    return confirmAlert({
      title: "Discard the pending scan?",
      message:
        "The pending PDFs move to discarded/; the newest five files stay.",
      primaryAction: {
        title: "Discard Scan",
        style: Alert.ActionStyle.Destructive,
      },
    });
  }
  if (action.confirm === "attention") {
    return confirmAlert({
      title: "Submit although the last Scan More failed?",
      message:
        "The sheets of that Scan More are not in the pending scan. Submit only when the pending pages are all there.",
      primaryAction: {
        title: "Submit Scan",
        style: Alert.ActionStyle.Destructive,
      },
    });
  }
  if (action.confirm === "submit") {
    return confirmAlert({
      title: `Submit ${summary}?`,
      message:
        "Count the sheets first: the scanner reports a feeder that stopped mid-stack as a success. Scan More appends the rest.",
      primaryAction: { title: "Submit Scan" },
    });
  }
  return true;
}

const ROW_ICON: Record<ActionRow["icon"], Image.ImageLike> = {
  scan: Icon.Play,
  more: Icon.Plus,
  submit: Icon.Checkmark,
  discard: { source: Icon.Trash, tintColor: Color.Red },
};

function stepIcon(state: StepState): Image.ImageLike {
  switch (state) {
    case "done":
      return { source: Icon.CheckCircle, tintColor: Color.Green };
    case "current":
      return { source: Icon.ArrowRightCircle, tintColor: Color.Blue };
    case "failed":
      return { source: Icon.Warning, tintColor: Color.Orange };
    case "todo":
      return { source: Icon.Circle, tintColor: Color.SecondaryText };
  }
}

function ScanLog() {
  const { data, isLoading } = useCachedPromise(loadLog, [], {
    keepPreviousData: true,
    onError: NOOP,
  });
  const body =
    data === undefined ? "" : data.ok ? data.lines.join("\n") : data.message;
  return (
    <Detail
      navigationTitle="Scan Log"
      isLoading={isLoading && data === undefined}
      markdown={`\`\`\`\n${body}\n\`\`\``}
    />
  );
}

function footerAction(action: ViewAction, reload: () => void) {
  return action.id === "open-log" ? (
    <Action.Push key={action.id} title={action.title} target={<ScanLog />} />
  ) : (
    <Action
      key={action.id}
      title={action.title}
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={reload}
    />
  );
}

function openArgoAction() {
  return (
    <Action
      title="Open in Argo"
      shortcut={Keyboard.Shortcut.Common.Open}
      onAction={() => open(`${documentsUrl()}/scan`)}
    />
  );
}

function footerSection(flow: FlowActions, reload: () => void) {
  return (
    <ActionPanel.Section>
      {flow.footer.map((action) => footerAction(action, reload))}
      {openArgoAction()}
    </ActionPanel.Section>
  );
}

function newScanSection(flow: FlowActions, run: Run) {
  if (flow.newScan.length === 0) return null;
  return (
    <ActionPanel.Section title="New scan (files the pending one first)">
      {flow.newScan.map((action) => (
        <Action key={action.id} title={action.title} onAction={run(action)} />
      ))}
    </ActionPanel.Section>
  );
}

// A Next row: its own action first, then the new scans, then the footer.
function nextPanel(
  action: ViewAction,
  flow: FlowActions,
  run: Run,
  reload: () => void,
) {
  return (
    <ActionPanel>
      <Action
        title={action.title}
        style={
          action.confirm === "discard"
            ? Action.Style.Destructive
            : Action.Style.Regular
        }
        onAction={run(action)}
      />
      {newScanSection(flow, run)}
      {footerSection(flow, reload)}
    </ActionPanel>
  );
}

// A Progress row never runs a scan, submit or discard: Refresh first.
function readOnlyPanel(flow: FlowActions, reload: () => void) {
  const refresh = flow.footer.filter((action) => action.id === "refresh");
  const rest = flow.footer.filter((action) => action.id !== "refresh");
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {[...refresh, ...rest].map((action) => footerAction(action, reload))}
        {openArgoAction()}
      </ActionPanel.Section>
    </ActionPanel>
  );
}

// paper did not answer: the only things left to do are look again or open Argo.
function silentPanel(reload: () => void) {
  return (
    <ActionPanel>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={reload}
      />
      <Action
        title="Open in Argo"
        shortcut={Keyboard.Shortcut.Common.Open}
        onAction={() => open(`${documentsUrl()}/scan`)}
      />
    </ActionPanel>
  );
}

function reviewPanel(row: ReviewRow, run: Run) {
  return (
    <ActionPanel>
      {row.decisions.map((decision) => (
        <Action
          key={decision.id}
          title={decision.title}
          onAction={run(decision)}
        />
      ))}
      <Action
        title="Decide in Argo"
        onAction={() => open(`${documentsUrl()}/review`)}
      />
      <Action.CopyToClipboard title="Copy Name" content={row.name} />
    </ActionPanel>
  );
}

function stepRow(step: Step, flow: FlowActions, reload: () => void) {
  return (
    <List.Item
      key={step.id}
      title={step.title}
      subtitle={step.subtitle}
      icon={stepIcon(step.state)}
      accessories={step.tag ? [{ tag: step.tag }] : []}
      actions={readOnlyPanel(flow, reload)}
    />
  );
}

// The Next section: one row per main action; while a scan runs, the running
// row; when paper did not answer, the failure row.
function nextRows(
  scan: ScanState,
  flow: FlowActions,
  run: Run,
  reload: () => void,
  nowMs: number,
) {
  if (!scan.ok) {
    return (
      <List.Item
        title="Scan unavailable"
        subtitle={scan.message}
        icon={{ source: Icon.Warning, tintColor: Color.Orange }}
        actions={silentPanel(reload)}
      />
    );
  }
  const rows = actionRows(scan);
  if (rows.length > 0) {
    return rows.map((row) => (
      <List.Item
        key={`next-${row.action.id}`}
        title={row.action.title}
        subtitle={row.subtitle}
        icon={ROW_ICON[row.icon]}
        actions={nextPanel(row.action, flow, run, reload)}
      />
    ));
  }
  const running = scanningRow(scan, nowMs);
  if (!running) return null;
  return (
    <List.Item
      key="next-scanning"
      title={running.title}
      subtitle={running.subtitle}
      icon={Icon.Clock}
      actions={<ActionPanel>{footerSection(flow, reload)}</ActionPanel>}
    />
  );
}

export default function Scanner() {
  const options = { keepPreviousData: true, onError: NOOP };
  const {
    data: scan,
    isLoading: scanLoading,
    revalidate: revalidateScan,
  } = useCachedPromise(loadScan, [], options);
  const mode = scan?.ok ? checkMode(scan) : null;
  const {
    data: check,
    isLoading: checkLoading,
    revalidate: revalidateCheck,
  } = useCachedPromise(checkFor, [mode], options);
  const {
    data: inbox,
    isLoading: inboxLoading,
    revalidate: revalidateInbox,
  } = useCachedPromise(loadInbox, [], options);

  // The view's own starts and results: the poll is faster for a while after a
  // start, and the result of an action is toasted by the action, not by a poll.
  const startedAt = useRef<number | null>(null);
  const previous = useRef<ScanState | undefined>(undefined);
  const scanBusy = useRef(false);
  const inboxBusy = useRef(false);
  // A check can outlast the poll; a new one would drop it before it answers.
  const checkBusy = useRef(false);
  checkBusy.current = checkLoading;
  scanBusy.current = scanLoading;
  inboxBusy.current = inboxLoading;

  const now = Date.now();
  const scanInterval = pollMs(scan, startedAt.current, now);
  const inboxInterval = inboxPollMs(inbox, scan, now);

  useEffect(() => {
    const timer = setInterval(() => {
      if (scanBusy.current) return;
      revalidateScan();
      if (mode && !checkBusy.current) revalidateCheck();
    }, scanInterval);
    return () => clearInterval(timer);
  }, [scanInterval, mode, revalidateScan, revalidateCheck]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!inboxBusy.current) revalidateInbox();
    }, inboxInterval);
    return () => clearInterval(timer);
  }, [inboxInterval, revalidateInbox]);

  useEffect(() => {
    if (scan === undefined) return;
    const toast = resultToast(previous.current, scan);
    previous.current = scan;
    if (toast) {
      void showToast({
        style: toast.ok ? Toast.Style.Success : Toast.Style.Failure,
        title: toast.message,
      });
    }
  }, [scan]);

  const reload = (): void => {
    revalidateScan();
    revalidateInbox();
  };

  const summary = scan ? pendingSummary(scan) : "";
  const run: Run = (action) => async () => {
    if (!(await confirmed(action, summary))) return;
    if (scanModeOf(action.id)) startedAt.current = Date.now();
    await runWithToast(action.title, () => runFlowAction(action));
    // The action's own toast says the result; the poll must not repeat it.
    previous.current = undefined;
    reload();
  };

  const steps = scan ? journey(scan, check ?? null, inbox, now) : [];
  const flow = scan ? flowActions(scan) : NO_FLOW;
  const decisions = reviewRows(inbox);

  return (
    <List
      isLoading={scanLoading && scan === undefined}
      navigationTitle="Scan"
      searchBarPlaceholder="Scan, review and filed documents"
    >
      {scan === undefined ? null : (
        <List.Section title="Next" subtitle={headline(scan, check ?? null)}>
          {nextRows(scan, flow, run, reload, now)}
        </List.Section>
      )}
      {scan?.ok ? (
        <List.Section title="Progress">
          {steps.map((step) => stepRow(step, flow, reload))}
        </List.Section>
      ) : null}
      {decisions.length > 0 ? (
        <List.Section title="Needs your decision">
          {decisions.map((row) => (
            <List.Item
              key={row.name}
              title={row.name}
              subtitle={row.subtitle}
              icon={Icon.Document}
              accessories={row.tag ? [{ tag: row.tag }] : []}
              actions={reviewPanel(row, run)}
            />
          ))}
        </List.Section>
      ) : null}
      {inbox?.ok && inbox.waiting.length > 0 ? (
        <List.Section title="Waiting in the inbox">
          {inbox.waiting.map((file) => (
            <List.Item
              key={file.name}
              title={file.name}
              icon={Icon.Document}
              accessories={
                file.size === null ? [] : [{ text: sizeText(file.size) }]
              }
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard
                    title="Copy Name"
                    content={file.name}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
      {inbox?.ok ? filedSection(inbox) : null}
      {inbox && !inbox.ok ? inboxFailure(inbox) : null}
    </List>
  );
}

function filedSection(inbox: Extract<InboxState, { ok: true }>) {
  return (
    <List.Section title={filedTitle(inbox)}>
      {filedRows(inbox).map((row, index) => (
        <List.Item
          key={`${row.title}-${index}`}
          title={row.title}
          subtitle={row.subtitle}
          icon={Icon.Document}
          accessories={row.date ? [{ text: row.date }] : []}
          actions={
            <ActionPanel>
              <Action
                title="Open in Argo"
                onAction={() => open(documentsUrl())}
              />
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
}

function inboxFailure(inbox: Extract<InboxState, { ok: false }>) {
  return (
    <List.Section title="Inbox">
      <List.Item
        title="Inbox unavailable"
        subtitle={inbox.message}
        icon={{ source: Icon.Warning, tintColor: Color.Orange }}
        actions={
          <ActionPanel>
            <Action
              title="Open in Argo"
              onAction={() => open(documentsUrl())}
            />
          </ActionPanel>
        }
      />
    </List.Section>
  );
}
