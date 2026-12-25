import { beforeEach, describe, expect, it, vi } from "vitest";

// Argo and paper are both faked: no test reaches a route, a scanner or a file.
const argoFetch = vi.hoisted(() => vi.fn());
const runPaper = vi.hoisted(() => vi.fn());
vi.mock("../lib/argo", () => ({ argoFetch }));
vi.mock("../paper/run", () => ({ runPaper }));

import { loadInbox, runFlowAction } from "./view-run";
import { ACTION_IDS, ViewAction } from "./view";

const DECIDE: ViewAction = {
  id: "decide-single",
  title: "File as One Document",
  request: {
    method: "POST",
    path: "/paper/inbox/example.pdf/decide",
    body: { single: true },
  },
};

beforeEach(() => {
  argoFetch.mockReset();
  runPaper.mockReset();
});

describe("loadInbox", () => {
  it("reads GET /paper/inbox", async () => {
    argoFetch.mockResolvedValue({ waiting: [], review: [], filed: [] });
    await expect(loadInbox()).resolves.toMatchObject({ ok: true });
    expect(argoFetch).toHaveBeenCalledWith("/paper/inbox", expect.anything());
    expect(runPaper).not.toHaveBeenCalled();
  });

  it("carries the route's error text", async () => {
    argoFetch.mockRejectedValue(new Error('503: {"error":"unavailable"}'));
    await expect(loadInbox()).resolves.toEqual({
      ok: false,
      message: "unavailable",
    });
  });
});

describe("runFlowAction with a review decision", () => {
  it("posts the request and shows the route's message", async () => {
    argoFetch.mockResolvedValue({ message: "Decided", name: "x.pdf" });
    await expect(runFlowAction(DECIDE)).resolves.toEqual({
      ok: true,
      message: "Decided",
    });
    expect(argoFetch).toHaveBeenCalledWith("/paper/inbox/example.pdf/decide", {
      method: "POST",
      body: '{"single":true}',
    });
    expect(runPaper).not.toHaveBeenCalled();
  });

  it("shows a refusal's reason", async () => {
    argoFetch.mockRejectedValue(new Error('409: {"error":"not in review"}'));
    await expect(runFlowAction(DECIDE)).resolves.toEqual({
      ok: false,
      message: "not in review",
    });
  });
});

const start = (mode: string) => ["scan", "start", "--mode", mode];

// Every id the view offers, with the paper verb it runs; null has none.
const VERBS: [string, ViewAction["confirm"], string[] | null][] = [
  ["scan-document", undefined, start("feeder")],
  ["scan-fronts", undefined, start("fronts")],
  ["scan-flatbed", undefined, start("flatbed")],
  ["scan-backs", undefined, start("backs")],
  ["scan-more", undefined, start("more")],
  ["submit", "submit", ["scan", "submit"]],
  ["submit", "attention", ["scan", "submit", "--force"]],
  ["submit-fronts", "submit", ["scan", "submit"]],
  ["discard", "discard", ["scan", "discard"]],
  ["open-log", undefined, null],
  ["refresh", undefined, null],
];

describe("runFlowAction with a paper verb", () => {
  it("names every action id", () => {
    expect(new Set(VERBS.map(([id]) => id))).toEqual(new Set(ACTION_IDS));
  });

  it.each(VERBS)("%s (confirm: %s)", async (id, confirm, args) => {
    runPaper.mockResolvedValue('{"ok":true,"message":"Done"}');
    const result = await runFlowAction({ id, title: id, confirm });
    if (args) {
      expect(result).toEqual({ ok: true, message: "Done" });
      expect(runPaper.mock.calls).toEqual([[args, expect.any(Number)]]);
    } else {
      expect(result).toEqual({
        ok: false,
        message: `No paper verb for ${id}`,
      });
      expect(runPaper).not.toHaveBeenCalled();
    }
    expect(argoFetch).not.toHaveBeenCalled();
  });
});
