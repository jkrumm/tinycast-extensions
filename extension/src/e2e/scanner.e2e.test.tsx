import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, ReactNode } from "react";
import type { ReactTestRenderer } from "react-test-renderer";
import { ActionPanel, List } from "@raycast/api";
import { assertNoBadSubstrings, renderCommand, waitFor } from "./render";
import { FIXTURES, SILENT, ScanFixture } from "../scan/fixtures";

// Only the impure paper calls are mocked: the view runs on the fixtures.
const state = vi.hoisted(() => ({
  fixture: null as unknown as ScanFixture,
}));

vi.mock("../scan/view-run", () => ({
  loadScan: () => Promise.resolve(state.fixture.scan),
  loadCheck: () => Promise.resolve(state.fixture.check),
  loadInbox: () => Promise.resolve(state.fixture.inbox),
  loadLog: () => Promise.resolve({ ok: true, lines: ["scan started"] }),
  runAction: vi.fn(),
  runFlowAction: vi.fn(),
}));

import Scanner from "../scanner";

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

let renderer: ReactTestRenderer | null = null;
afterEach(() => {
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
const headlineOf = (r: ReactTestRenderer) =>
  sections(r)[0]?.props.subtitle as string;
const textOf = (items: ReturnType<typeof rows>) =>
  items
    .map((row) => `${row.props.title} ${row.props.subtitle ?? ""}`)
    .join("\n");

describe("scanner view", () => {
  it("walks the journey of an empty feeder with the next step first", async () => {
    const r = await mount(FIXTURES.idle);
    const items = rows(r);
    assertNoBadSubstrings(textOf(items), "idle scanner");

    expect(headlineOf(r)).toBe("Feeder is empty");
    expect(items.map((row) => row.props.title)).toEqual([
      "Load the paper",
      "Scan",
      "Count the pages, submit",
      "Filing",
    ]);
    expect(items[0]!.props.subtitle).toBe(
      "Put the stack in the feeder, or one sheet on the glass",
    );
    expect(actionTitles(items[0]!.props.actions)).toEqual([
      "Scan Document",
      "Scan Fronts (Double-Sided Stack)",
      "Scan Flatbed",
      "Open Scan Log",
      "Refresh",
      "Open in Argo",
    ]);
  });

  it("shows the running fronts scan with its page and elapsed time", async () => {
    const r = await mount(FIXTURES.scanningFronts);
    const items = rows(r);
    assertNoBadSubstrings(textOf(items), "scanning scanner");

    expect(headlineOf(r)).toBe("Scanning fronts · page 3");
    expect(items[1]!.props.title).toBe("Scan the fronts");
    expect(items[1]!.props.subtitle).toMatch(/^Page 3 · \d:\d{2}$/);
    expect(actionTitles(items[1]!.props.actions)).toEqual([
      "Open Scan Log",
      "Refresh",
      "Open in Argo",
    ]);
  });

  it("offers the backs with the fronts' page count after the fronts", async () => {
    const r = await mount(FIXTURES.frontsPending);
    const items = rows(r);
    assertNoBadSubstrings(textOf(items), "fronts scanner");

    expect(headlineOf(r)).toBe("9 fronts scanned, backs next");
    expect(items[1]!.props.accessories).toEqual([{ tag: "9 pages" }]);
    expect(items[2]!.props.title).toBe("Turn the stack, scan the backs");
    expect(items[2]!.props.subtitle).toBe(
      "Turn the stack over and put it back in the feeder",
    );
    expect(actionTitles(items[0]!.props.actions)).toEqual([
      "Scan Backs",
      "Scan More (Append Pages)",
      "Submit Fronts Only",
      "Discard Scan",
      "Open Scan Log",
      "Refresh",
      "Open in Argo",
    ]);
  });

  it("shows the two parts and the sum to submit", async () => {
    const r = await mount(FIXTURES.twoPartsPending);
    const items = rows(r);
    expect(items[2]!.props.subtitle).toBe("fronts had 9");
    expect(items[3]!.props.subtitle).toBe("9 fronts + 8 backs = 17 pages");
    expect(actionTitles(items[0]!.props.actions).slice(0, 3)).toEqual([
      "Submit Scan",
      "Scan More (Append Pages)",
      "Discard Scan",
    ]);
  });

  it("fails submit with the attention and offers the new scans under their section", async () => {
    const r = await mount(FIXTURES.attention);
    const items = rows(r);
    assertNoBadSubstrings(textOf(items), "attention scanner");

    expect(headlineOf(r)).toBe("Last batch failed");
    expect(items[2]!.props.subtitle).toBe(
      "Last batch failed: Scan More: the added sheets were blank",
    );
    expect(actionTitles(items[0]!.props.actions)).toEqual([
      "Submit Scan",
      "Scan More (Append Pages)",
      "Discard Scan",
      "Scan Document",
      "Scan Fronts (Double-Sided Stack)",
      "Scan Flatbed",
      "Open Scan Log",
      "Refresh",
      "Open in Argo",
    ]);
  });

  it("lists the review decisions, the waiting files and the filed documents", async () => {
    const r = await mount(FIXTURES.reviewWaitingFiled);
    const items = rows(r);
    assertNoBadSubstrings(textOf(items), "review scanner");

    const titles = sections(r).map((section) => String(section.props.title));
    expect(titles[0]).toBe("Scan");
    expect(titles).toContain("Needs your decision");
    expect(titles).toContain("Waiting in the inbox");
    expect(
      titles.some((title) =>
        /^Recently filed · as of \d{2}:\d{2}$/.test(title),
      ),
    ).toBe(true);

    const review = items.find(
      (row) => row.props.title === "scan-2026-01-03-090000.pdf",
    );
    expect(review).toBeDefined();
    expect(review!.props.accessories).toEqual([
      { tag: "5 documents: 1-8, 9, 10-11, 12-13, 14" },
    ]);
    expect(actionTitles(review!.props.actions)).toEqual([
      "File as Proposed (5 Documents)",
      "File as One Document",
      "Decide in Argo",
      "Copy Name",
    ]);
    expect(
      items.some((row) => String(row.props.title).endsWith("-hinten.pdf")),
    ).toBe(false);

    expect(items[3]!.props.subtitle).toBe(
      "1 file in the inbox, the pipeline runs every 5 minutes",
    );
    const waiting = items.find(
      (row) => row.props.title === "scan-2026-01-02-101500.pdf",
    );
    expect(waiting!.props.accessories).toEqual([{ text: "2.3 MB" }]);

    const filed = items.find(
      (row) => row.props.title === "Example Insurance policy 2026",
    );
    expect(filed!.props.subtitle).toBe("Example Insurance · insurance");
    assertNoBadSubstrings(textOf(items), "review, waiting and filed");
  });

  it("shows one failed row and the way out when paper did not answer", async () => {
    const r = await mount(SILENT);
    const items = rows(r);
    assertNoBadSubstrings(textOf(items), "silent scanner");

    const scan = items.find((row) => row.props.title === "Scan unavailable");
    expect(scan).toBeDefined();
    expect(scan!.props.subtitle).toBe("paper did not answer");
    expect(actionTitles(scan!.props.actions)).toEqual([
      "Refresh",
      "Open in Argo",
    ]);
    expect(items.some((row) => row.props.title === "Load the paper")).toBe(
      false,
    );
    expect(items.some((row) => row.props.title === "Inbox unavailable")).toBe(
      true,
    );
  });
});
