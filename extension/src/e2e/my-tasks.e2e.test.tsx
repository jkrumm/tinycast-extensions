import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { act } from "react";
import { Action, List } from "@raycast/api";
import { renderCommand, waitFor, assertNoBadSubstrings } from "./render";
import { __toasts } from "./raycast-fake";
import { TickTickProject, TickTickTask } from "../ticktick/types";
import { OpenTasksResult } from "../ticktick/load";

const loadOpenTasksMock = vi.fn<() => Promise<OpenTasksResult>>();
vi.mock("../ticktick/load", () => ({
  loadOpenTasks: () => loadOpenTasksMock(),
}));
const updateTask = vi.fn(async (_id: string, data: object) => ({
  title: "",
  ...data,
}));
type TaskCall = (projectId: string, id: string) => Promise<void>;
const completeTask = vi.fn<TaskCall>(async () => {});
const deleteTask = vi.fn<TaskCall>(async () => {});
vi.mock("../ticktick/client", () => ({
  client: {
    updateTask: (id: string, data: object) => updateTask(id, data),
    completeTask: (projectId: string, id: string) =>
      completeTask(projectId, id),
    deleteTask: (projectId: string, id: string) => deleteTask(projectId, id),
  },
}));
const confirmAlert = vi.fn(async () => false);
vi.mock("@raycast/api", async (original) => ({
  ...(await original<object>()),
  confirmAlert: () => confirmAlert(),
}));

import MyTasks from "../my-tasks";

const project: TickTickProject = {
  id: "p1",
  name: "HomeLab",
  color: "#ff0000",
  sortOrder: 0,
  closed: false,
  groupId: null,
  viewMode: "list",
  permission: "write",
  kind: "TASK",
};

function task(overrides: Partial<TickTickTask>): TickTickTask {
  return {
    id: "t1",
    projectId: "p1",
    title: "Do the thing",
    content: "",
    desc: "",
    isAllDay: true,
    isFloating: false,
    startDate: null,
    dueDate: null,
    completedTime: null,
    timeZone: "Europe/Berlin",
    repeatFlag: null,
    priority: 0,
    status: 0,
    sortOrder: 0,
    kind: "TEXT",
    ...overrides,
  };
}

describe("my-tasks command", () => {
  beforeEach(() => {
    loadOpenTasksMock.mockReset();
  });

  it("renders the task list without crashing", async () => {
    loadOpenTasksMock.mockResolvedValue({
      projects: [project],
      tasks: [task({ id: "t1", title: "Fix the router" })],
    });

    const renderer = await renderCommand(<MyTasks />);
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );

    const items = renderer.root.findAllByType(List.Item);
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((i) => i.props.title === "Fix the router")).toBe(true);
  });

  it("renders an empty state instead of crashing when there are no tasks", async () => {
    loadOpenTasksMock.mockResolvedValue({ projects: [], tasks: [] });
    const renderer = await renderCommand(<MyTasks />);
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );
    expect(renderer.root.findAllByType(List.EmptyView)).toHaveLength(1);
  });

  it("marks the navigationTitle offline (with age) when a refresh fails over cached data", async () => {
    loadOpenTasksMock.mockResolvedValueOnce({
      projects: [project],
      tasks: [task({ id: "t1", title: "Cached task" })],
    });
    const renderer = await renderCommand(<MyTasks />);
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );
    expect(renderer.root.findByType(List).props.navigationTitle).toBe("Tasks");

    loadOpenTasksMock.mockRejectedValue(new Error("ECONNREFUSED"));
    const refresh = renderer.root
      .findAllByType(Action)
      .find((a) => a.props.title === "Aktualisieren")!;
    await act(async () => {
      refresh.props.onAction();
    });
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );

    const title = renderer.root.findByType(List).props
      .navigationTitle as string;
    expect(title).toBe("Tasks · offline, from just now");

    const items = renderer.root.findAllByType(List.Item).map((i) => i.props);
    expect(items.some((i) => i.title === "Cached task")).toBe(true);
    assertNoBadSubstrings(title, "my-tasks offline navigationTitle");
    assertNoBadSubstrings(
      items.map((i) => String(i.title)).join(", "),
      "my-tasks offline item titles",
    );
  });

  it("shows the error, not an empty list, when the first load fails", async () => {
    loadOpenTasksMock.mockRejectedValue(new Error("ECONNREFUSED"));
    const renderer = await renderCommand(<MyTasks />);
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );
    const empty = renderer.root.findByType(List.EmptyView).props;
    expect(empty.title).toBe("TickTick nicht erreichbar");
    expect(empty.description).toContain("ECONNREFUSED");
  });

  it("sends the task's projectId with quick changes and reads again", async () => {
    loadOpenTasksMock.mockResolvedValue({
      projects: [project],
      tasks: [task({})],
    });
    const renderer = await renderCommand(<MyTasks />);
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );
    for (const title of ["Hoch", "Morgen"]) {
      const action = renderer.root
        .findAllByType(Action)
        .find((a) => a.props.title === title)!;
      await act(async () => {
        await action.props.onAction();
      });
    }
    expect(updateTask.mock.calls.map(([, data]) => data)).toEqual([
      expect.objectContaining({ priority: 5, projectId: "p1" }),
      expect.objectContaining({ projectId: "p1", dueDate: expect.any(String) }),
    ]);
    expect(loadOpenTasksMock).toHaveBeenCalledTimes(3);
  });
});

describe("my-tasks repeated presses", () => {
  beforeEach(() => {
    loadOpenTasksMock.mockReset();
    loadOpenTasksMock.mockResolvedValue({
      projects: [project],
      tasks: [task({ id: "t1" }), task({ id: "t2" })],
    });
    updateTask.mockClear();
    completeTask.mockClear();
    deleteTask.mockClear();
    confirmAlert.mockClear();
    __toasts.length = 0;
  });

  async function opened() {
    const renderer = await renderCommand(<MyTasks />);
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );
    // The action of the nth task, in list order.
    const press = (title: string, nth = 0) =>
      void renderer.root
        .findAllByType(Action)
        .filter((a) => a.props.title === title)
        [nth].props.onAction();
    return { press };
  }

  const open = () => new Promise<never>(() => {});

  it("completes a task once and leaves another task free", async () => {
    completeTask.mockImplementationOnce(open);
    const { press } = await opened();
    await act(async () => {
      press("Als Erledigt Markieren");
      press("Als Erledigt Markieren");
    });
    await act(async () => press("Als Erledigt Markieren", 1));
    expect(completeTask.mock.calls.map(([, id]) => id)).toEqual(["t1", "t2"]);
    expect(__toasts.some((t) => t.style === "failure")).toBe(false);
  });

  it("says that a different change waits for the running one", async () => {
    updateTask.mockImplementationOnce(open);
    const { press } = await opened();
    await act(async () => press("Morgen"));
    await act(async () => press("Hoch"));
    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(__toasts.at(-1)).toMatchObject({
      style: "failure",
      title: "Moment, die letzte Änderung läuft noch",
    });
  });

  it("asks to delete once while the question is open", async () => {
    let confirm!: (yes: boolean) => void;
    confirmAlert.mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (confirm = resolve)),
    );
    const { press } = await opened();
    await act(async () => {
      press("Aufgabe Löschen");
      press("Aufgabe Löschen");
    });
    await act(async () => confirm(true));
    expect(confirmAlert).toHaveBeenCalledTimes(1);
    expect(deleteTask).toHaveBeenCalledTimes(1);
  });
});
