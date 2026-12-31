import { beforeEach, describe, expect, it, vi } from "vitest";
import { __hudMessages, __openedTargets } from "./raycast-fake";

// Only the paper call is mocked: each command runs its real code against the
// canned one-line JSON answers below, and the HUD shows paper's message.
const paper = vi.hoisted(() => ({
  answer: "",
  calls: [] as string[][],
}));

vi.mock("../paper/run", () => ({
  PAPER_BIN: "paper",
  runPaper: (args: string[]) => {
    paper.calls.push(args);
    return Promise.resolve(paper.answer);
  },
}));

import PrintSelection from "../print-selection";
import PrintSelectionSimplex from "../print-selection-simplex";
import Documents from "../documents";

describe("print and documents commands", () => {
  beforeEach(() => {
    paper.calls = [];
    paper.answer = "";
    __hudMessages.length = 0;
    __openedTargets.length = 0;
  });

  it("Print Selection asks for a Finder file first and never calls paper", async () => {
    await PrintSelection();
    await PrintSelectionSimplex();
    expect(paper.calls).toEqual([]);
    expect(__hudMessages).toEqual([
      "Select a file in Finder first",
      "Select a file in Finder first",
    ]);
  });

  it("Documents opens Argo's Documents page, not the API", async () => {
    await Documents();
    expect(__openedTargets).toHaveLength(1);
    expect(__openedTargets[0]).toMatch(/^https:\/\/[^/]+\/documents$/);
    expect(__openedTargets[0]).not.toContain("/api");
  });
});
