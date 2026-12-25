import { describe, it, expect } from "vitest";
import { editPatch } from "./edit";
import { TickTickTask } from "./types";

const task = {
  id: "t1",
  projectId: "p1",
  title: "Call",
  dueDate: "2026-03-02",
} as TickTickTask;
const values = {
  title: "Call Tom",
  content: "",
  priority: "0",
  dueDate: new Date("2026-03-02"),
};

describe("editPatch", () => {
  it("a title-only edit sends no dueDate", () => {
    expect(editPatch(task, values)).not.toHaveProperty("dueDate");
    expect(
      editPatch({ ...task, dueDate: null }, { ...values, dueDate: null }),
    ).not.toHaveProperty("dueDate");
  });

  it("sends a changed or cleared day", () => {
    const moved = { ...values, dueDate: new Date("2026-03-05T12:00:00+01:00") };
    expect(editPatch(task, moved).dueDate).toBe("2026-03-05");
    expect(editPatch(task, { ...values, dueDate: null }).dueDate).toBeNull();
  });
});
