import { afterEach, describe, expect, it, vi } from "vitest";
import { act, isValidElement, ReactElement, ReactNode } from "react";
import type { ReactTestInstance, ReactTestRenderer } from "react-test-renderer";
import { ActionPanel, List } from "@raycast/api";
import { assertNoBadSubstrings, renderCommand, waitFor } from "./render";
import { FIXTURES, SILENT, ScanFixture } from "../scan/fixtures";

// Only the impure calls are mocked: the view runs on the fixtures.
const state = vi.hoisted(() => ({
  fixture: null as unknown as ScanFixture,
  runFlowAction: vi.fn(),
  loadCheck: vi.fn(),
}));

vi.mock("../scan/view-run", () => ({
  loadScan: () => Promise.resolve(state.fixture.scan),
  loadCheck: state.loadCheck,
  loadInbox: () => Promise.resolve(state.fixture.inbox),
  loadLog: () => Promise.resolve({ ok: true, lines: ["scan started"] }),
  runFlowAction: state.runFlowAction,
}));

import Scanner from "../scanner";
import { POLL_SCAN_IDLE_MS } from "../scan/view";

// The titles of the actions in an ActionPanel, in order (sections are skipped).
function actionTitles(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(actionTitles);
  if (!isValidElement(node)) return [];
  const type: unknown = node.type;
  const props = node.props as { title?: unknown; children?: ReactNode };
  const own =
    type !== ActionPanel &&
    type !== ActionPanel.Section &&
    typeof props.title === "string"
      ? [props.title]
      : [];
  return [...own, ...actionTitles(props.children)];
}

// The elements of an ActionPanel with that title.
function elements(node: ReactNode, title: string): ReactElement[] {
  if (Array.isArray(node))
    return node.flatMap((child) => elements(child, title));
  if (!isValidElement(node)) return [];
  const props = node.props as { title?: unknown; children?: ReactNode };
  return props.title === title ? [node] : elements(props.children, title);
}

state.loadCheck.mockImplementation(() => Promise.resolve(state.fixture.check));

let renderer: ReactTestRenderer | null = null;
afterEach(() => {
  vi.useRealTimers();
  renderer?.unmount();
  renderer = null;
});

async function mount(fixture: ScanFixture): Promise<ReactTestRenderer> {
  state.fixture = fixture;
  renderer = await renderCommand(<Scanner />);
  await waitFor(() => renderer!.root.findAllByType(List.Item).length > 0);
  return renderer;
}

const rows = (r: ReactTestRenderer) => r.root.findAllByType(List.Item);
const sections = (r: ReactTestRenderer) => r.root.findAllByType(List.Section);
const sectionOf = (r: ReactTestRenderer, title: string) =>
  sections(r).find((section) => section.props.title === title);
const subtitleOf = (r: ReactTestRenderer, title: string) =>
  sectionOf(r, title)?.props.subtitle as string | undefined;
const rowsIn = (r: ReactTestRenderer, title: string): ReactTestInstance[] =>
  sectionOf(r, title)?.findAllByType(List.Item) ?? [];
const rowIn = (
  r: ReactTestRenderer,
  section: string,
  row: string,
): ReactTestInstance => {
  const found = rowsIn(r, section).find((item) => item.props.title === row);
  if (!found) throw new Error(`no row "${row}" in section "${section}"`);
  return found;
};
const textOf = (items: ReturnType<typeof rows>) =>
  items
    .map((row) => `${row.props.title} ${row.props.subtitle ?? ""}`)
    .join("\n");

describe("scanner view", () => {
  it("offers the scans under Next and the steps read-only under Progress", async () => {
    const r = await mount(FIXTURES.idle);
    assertNoBadSubstrings(textOf(rows(r)), "idle scanner");

    expect(
      sections(r)
        .slice(0, 2)
        .map((s) => s.props.title),
    ).toEqual(["Next", "Progress"]);
    expect(subtitleOf(r, "Next")).toBe("Feeder is empty");
    expect(rowsIn(r, "Next").map((row) => row.props.title)).toEqual([
      "Scan Document",
      "Scan Fronts (Double-Sided Stack)",
      "Scan Flatbed",
    ]);
    expect(
      actionTitles(rowIn(r, "Next", "Scan Document").props.actions),
    ).toEqual(["Scan Document", "Open Scan Log", "Refresh", "Open in Argo"]);

    expect(rowsIn(r, "Progress").map((row) => row.props.title)).toEqual([
      "Load the paper",
      "Scan",
      "Count the pages, submit",
      "Filing",
    ]);
    expect(rowIn(r, "Progress", "Load the paper").props.subtitle).toBe(
      "Put the stack in the feeder, or one sheet on the glass",
    );
  });

  it("gives every step row only the read-only actions", async () => {
    const r = await mount(FIXTURES.frontsPending);
    for (const row of rowsIn(r, "Progress")) {
      expect(actionTitles(row.props.actions)).toEqual([
        "Refresh",
        "Open Scan Log",
        "Open in Argo",
      ]);
    }
  });

  it("shows the running scan as the one Next row, with its page and elapsed time", async () => {
    const r = await mount(FIXTURES.scanningFronts);
    assertNoBadSubstrings(textOf(rows(r)), "scanning scanner");

    expect(subtitleOf(r, "Next")).toBe("Scanning fronts · page 3");
    const running = rowsIn(r, "Next");
    expect(running).toHaveLength(1);
    expect(running[0]!.props.title).toBe("Scanning fronts");
    expect(running[0]!.props.subtitle).toMatch(/^Page 3 · \d:\d{2}$/);
    expect(actionTitles(running[0]!.props.actions)).toEqual([
      "Open Scan Log",
      "Refresh",
      "Open in Argo",
    ]);

    const step = rowIn(r, "Progress", "Scan the fronts");
    expect(step.props.subtitle).toMatch(/^Page 3 · \d:\d{2}$/);
    expect(actionTitles(step.props.actions)).toEqual([
      "Refresh",
      "Open Scan Log",
      "Open in Argo",
    ]);
  });

  it("offers the backs, Scan More, Submit Fronts Only and Discard after the fronts", async () => {
    const r = await mount(FIXTURES.frontsPending);
    assertNoBadSubstrings(textOf(rows(r)), "fronts scanner");

    expect(subtitleOf(r, "Next")).toBe("9 fronts scanned, backs next");
    expect(rowsIn(r, "Next").map((row) => row.props.title)).toEqual([
      "Scan Backs",
      "Scan More (Append Pages)",
      "Submit Fronts Only",
      "Discard Scan",
    ]);
    expect(rowIn(r, "Next", "Submit Fronts Only").props.subtitle).toBe(
      "File the fronts without backs",
    );
    expect(actionTitles(rowIn(r, "Next", "Scan Backs").props.actions)[0]).toBe(
      "Scan Backs",
    );

    expect(rowIn(r, "Progress", "Scan the fronts").props.accessories).toEqual([
      { tag: "9 pages" },
    ]);
    expect(
      rowIn(r, "Progress", "Turn the stack, scan the backs").props.subtitle,
    ).toBe("Turn the stack over and put it back in the feeder");
  });

  it("shows the two parts and the sum to submit, and each Next row runs its own action first", async () => {
    const r = await mount(FIXTURES.twoPartsPending);
    assertNoBadSubstrings(textOf(rows(r)), "two parts scanner");

    expect(rowsIn(r, "Next").map((row) => row.props.title)).toEqual([
      "Submit Scan",
      "Scan More (Append Pages)",
      "Discard Scan",
    ]);
    expect(rowIn(r, "Next", "Submit Scan").props.subtitle).toBe(
      "File 9 fronts + 8 backs = 17 pages to the inbox",
    );
    for (const row of rowsIn(r, "Next")) {
      expect(actionTitles(row.props.actions)[0]).toBe(row.props.title);
    }

    expect(
      rowIn(r, "Progress", "Turn the stack, scan the backs").props.subtitle,
    ).toBe("fronts had 9");
    expect(rowIn(r, "Progress", "Count the pages, submit").props.subtitle).toBe(
      "9 fronts + 8 backs = 17 pages",
    );
  });

  it("fails submit with the attention and offers the new scans under their section", async () => {
    const r = await mount(FIXTURES.attention);
    assertNoBadSubstrings(textOf(rows(r)), "attention scanner");

    expect(subtitleOf(r, "Next")).toBe("Last batch failed");
    expect(rowsIn(r, "Next").map((row) => row.props.title)).toEqual([
      "Submit Scan",
      "Scan More (Append Pages)",
      "Discard Scan",
    ]);
    expect(rowIn(r, "Next", "Submit Scan").props.subtitle).toBe(
      "File 17 pages to the inbox",
    );
    expect(actionTitles(rowIn(r, "Next", "Submit Scan").props.actions)).toEqual(
      [
        "Submit Scan",
        "Scan Document",
        "Scan Fronts (Double-Sided Stack)",
        "Scan Flatbed",
        "Open Scan Log",
        "Refresh",
        "Open in Argo",
      ],
    );
    expect(rowIn(r, "Progress", "Count the pages, submit").props.subtitle).toBe(
      "Last batch failed: Scan More: the added sheets were blank",
    );
  });

  it("lists the review decisions, the waiting files and the filed documents", async () => {
    const r = await mount(FIXTURES.reviewWaitingFiled);
    const items = rows(r);
    assertNoBadSubstrings(textOf(items), "review scanner");

    const titles = sections(r).map((section) => String(section.props.title));
    expect(titles.slice(0, 2)).toEqual(["Next", "Progress"]);
    expect(titles).toContain("Needs your decision");
    expect(titles).toContain("Waiting in the inbox");
    expect(
      titles.some((title) =>
        /^Recently filed · as of \d{2}:\d{2}$/.test(title),
      ),
    ).toBe(true);

    const review = rowIn(
      r,
      "Needs your decision",
      "scan-2026-01-03-090000.pdf",
    );
    expect(review.props.accessories).toEqual([
      { tag: "5 documents: 1-8, 9, 10-11, 12-13, 14" },
    ]);
    expect(actionTitles(review.props.actions)).toEqual([
      "File as Proposed (5 Documents)",
      "File as One Document",
      "Decide in Argo",
      "Copy Name",
    ]);
    expect(
      items.some((row) => String(row.props.title).endsWith("-hinten.pdf")),
    ).toBe(false);

    expect(rowIn(r, "Progress", "Filing").props.subtitle).toBe(
      "1 file in the inbox, the pipeline runs every 5 minutes",
    );
    const waiting = rowIn(
      r,
      "Waiting in the inbox",
      "scan-2026-01-02-101500.pdf",
    );
    // Argo's inbox route sends no size: no accessory rather than "0 B".
    expect(waiting.props.accessories).toEqual([]);

    const filed = items.find(
      (row) => row.props.title === "Example Insurance policy 2026",
    );
    expect(filed!.props.subtitle).toBe("Example Insurance · insurance");
    assertNoBadSubstrings(textOf(items), "review, waiting and filed");
  });

  it("sends a review decision as the route request, never a paper call", async () => {
    state.runFlowAction.mockResolvedValue({ ok: true, message: "Decided" });
    const r = await mount(FIXTURES.reviewWaitingFiled);
    const review = rowIn(
      r,
      "Needs your decision",
      "scan-2026-01-03-090000.pdf",
    );
    const [proposed] = elements(
      review.props.actions,
      "File as Proposed (5 Documents)",
    );

    await (proposed!.props as { onAction: () => Promise<void> }).onAction();

    expect(state.runFlowAction).toHaveBeenCalledWith({
      id: "decide-split",
      title: "File as Proposed (5 Documents)",
      request: {
        method: "POST",
        path: "/paper/inbox/scan-2026-01-03-090000.pdf/decide",
        body: { split: "9,10,12,14" },
      },
    });
  });

  it("shows one failed row and the way out when paper did not answer", async () => {
    const r = await mount(SILENT);
    const items = rows(r);
    assertNoBadSubstrings(textOf(items), "silent scanner");

    const scan = rowIn(r, "Next", "Scan unavailable");
    expect(scan.props.subtitle).toBe("paper did not answer");
    expect(actionTitles(scan.props.actions)).toEqual([
      "Refresh",
      "Open in Argo",
    ]);
    expect(sectionOf(r, "Progress")).toBeUndefined();
    expect(items.some((row) => row.props.title === "Load the paper")).toBe(
      false,
    );
    expect(rowIn(r, "Inbox", "Inbox unavailable").props.subtitle).toBe(
      "paper did not answer in time",
    );
  });

  it("does not start a check while one runs, however slow it is", async () => {
    let answer!: () => void;
    state.loadCheck.mockClear();
    state.loadCheck.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(FIXTURES.idle.check);
        }),
    );
    state.fixture = FIXTURES.idle;
    vi.useFakeTimers();
    renderer = await renderCommand(<Scanner />);

    await act(() => vi.advanceTimersByTimeAsync(4 * POLL_SCAN_IDLE_MS));
    expect(state.loadCheck).toHaveBeenCalledTimes(1);

    await act(async () => answer());
    await act(() => vi.advanceTimersByTimeAsync(POLL_SCAN_IDLE_MS));
    expect(state.loadCheck).toHaveBeenCalledTimes(2);
  });
});
