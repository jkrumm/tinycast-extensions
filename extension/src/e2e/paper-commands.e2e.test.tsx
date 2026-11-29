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
import PrintCancel from "../print-cancel";
import Documents from "../documents";

const say = (message: string, ok = true) => {
  paper.answer = JSON.stringify({ ok, message });
};

describe("print and documents commands", () => {
  beforeEach(() => {
    paper.calls = [];
    paper.answer = "";
    __hudMessages.length = 0;
    __openedTargets.length = 0;
  });

  it("a refused or silent paper shows as the HUD", async () => {
    say("Printer stopped", false);
    await PrintCancel();
    paper.answer = "";
    await PrintCancel();
    expect(__hudMessages).toEqual(["Printer stopped", "paper did not answer"]);
  });

  it("Cancel Print Jobs cancels all jobs through paper", async () => {
    say("Cancelled 2 jobs");
    await PrintCancel();
    expect(paper.calls).toEqual([["print", "cancel", "--all"]]);
    expect(__hudMessages).toEqual(["Cancelled 2 jobs"]);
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
