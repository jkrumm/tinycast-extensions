import { beforeEach, describe, expect, it, vi } from "vitest";

// Argo and paper are both faked: no test reaches a route, a scanner or a file.
const argoFetch = vi.hoisted(() => vi.fn());
const runPaper = vi.hoisted(() => vi.fn());
vi.mock("../lib/argo", () => ({ argoFetch }));
vi.mock("../paper/run", () => ({ runPaper }));

import { loadInbox, runFlowAction } from "./view-run";
import type { ViewAction } from "./view";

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
