import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { isValidElement, ReactNode } from "react";
import { act } from "react";
import type { ReactTestRenderer } from "react-test-renderer";
import { List } from "@raycast/api";
import { __resetToasts, __toasts } from "./raycast-fake";
import { renderCommand, waitFor } from "./render";

// The Finder read and paper are faked; print/view-run stays real.
const state = vi.hoisted(() => ({
  read: vi.fn<() => Promise<string[]>>(),
  runPaper: vi.fn<(args: string[]) => Promise<string>>(),
}));

vi.mock("../print/finder", () => ({ selectedFinderPaths: state.read }));
vi.mock("../paper/run", () => ({ runPaper: state.runPaper }));

// An earlier launch's cached selection, answered at once. Every other load
// runs as usual.
vi.mock("@raycast/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@raycast/utils")>();
  const { loadSelection } = await import("../print/view-run");
  return {
    ...actual,
    useCachedPromise: (...args: Parameters<typeof actual.useCachedPromise>) => {
      const real = actual.useCachedPromise(...args);
      return args[0] === loadSelection
        ? { ...real, data: ["/old/older.pdf"], isLoading: true }
        : real;
    },
  };
});

import Printer from "../printer";

const STATUS = JSON.stringify({
  ok: true,
  printer: "Example_Printer",
  state: "idle",
  accepting: true,
  reasons: [],
  tonerPercent: 80,
  tonerLow: false,
  jobs: [],
});

function printAction(node: ReactNode): (() => Promise<void>) | undefined {
  if (Array.isArray(node)) return node.map(printAction).find(Boolean);
  if (!isValidElement(node)) return undefined;
  const props = node.props as {
    title?: string;
    onAction?: () => Promise<void>;
    children?: ReactNode;
  };
  return props.title === "Print Selected Finder File"
    ? props.onAction
    : printAction(props.children);
}

let renderer: ReactTestRenderer | null = null;
beforeEach(() => {
  __resetToasts();
  state.read.mockReset();
  state.runPaper.mockReset();
  state.runPaper.mockImplementation((args) =>
    Promise.resolve(
      args[1] === "status" ? STATUS : '{"ok":true,"message":"Sent"}',
    ),
  );
});
afterEach(() => {
  renderer?.unmount();
  renderer = null;
});

// Presses Print while the Finder read is still open, then answers it.
async function printBeforeTheReadEnds(selected: string[]): Promise<string[][]> {
  let answer!: (paths: string[]) => void;
  state.read.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  renderer = await renderCommand(<Printer />);
  await waitFor(() => renderer!.root.findAllByType(List.Item).length > 0);
  const print = printAction(
    renderer.root.findAllByType(List.Item)[0]!.props.actions,
  )!;
  const printed = () =>
    state.runPaper.mock.calls
      .map(([args]) => args)
      .filter((args) => args[1] !== "status");

  let done!: Promise<void>;
  await act(async () => {
    done = print();
  });
  expect(printed()).toEqual([]);
  await act(async () => {
    answer(selected);
    await done;
  });
  return printed();
}

describe("printer selection", () => {
  it("prints only the files of this view's read", async () => {
    await expect(printBeforeTheReadEnds(["/new/newer.pdf"])).resolves.toEqual([
      ["print", "/new/newer.pdf"],
    ]);
    expect(state.read).toHaveBeenCalledTimes(1);
  });

  it("asks for a selection when the read finds none", async () => {
    await expect(printBeforeTheReadEnds([])).resolves.toEqual([]);
    expect(__toasts.at(-1)!.title).toBe("Select a file in Finder first");
  });
});
