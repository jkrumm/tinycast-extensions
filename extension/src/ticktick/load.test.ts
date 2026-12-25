import { describe, it, expect, vi, afterEach } from "vitest";
import { argoFetch } from "../lib/argo";
import { loadOpenTasks } from "./load";

vi.mock("../lib/argo", () => ({ argoFetch: vi.fn() }));
const fetchMock = vi.mocked(argoFetch);

const list = (id: string, extra = {}) => ({
  id,
  name: id,
  closed: null,
  kind: "TASK",
  ...extra,
});
const open = (id: string, projectId: string) => ({ id, projectId, status: 0 });

function serve(lists: object[], inbox: object[]) {
  fetchMock.mockImplementation(async (path: string) => {
    if (path === "/ticktick/projects") return lists;
    const id = path.split("/")[3];
    return { tasks: id === "inbox" ? inbox : [open(`t-${id}`, id)] };
  });
}

describe("loadOpenTasks", () => {
  afterEach(() => fetchMock.mockReset());

  it("loads the inbox tasks under an Inbox list with their projectId", async () => {
    serve([list("work")], [open("i1", "inbox123")]);
    const { projects, tasks } = await loadOpenTasks();
    expect(tasks.map((t) => t.id)).toEqual(["t-work", "i1"]);
    expect(projects.map((p) => [p.id, p.name])).toEqual([
      ["work", "work"],
      ["inbox123", "Inbox"],
    ]);
  });

  it("has no Inbox list while the inbox holds no open task", async () => {
    serve([list("work")], []);
    const { projects } = await loadOpenTasks();
    expect(projects.map((p) => p.id)).toEqual(["work"]);
  });

  it("offers no closed and no note list", async () => {
    serve(
      [
        list("work"),
        list("old", { closed: true }),
        list("notes", { kind: "NOTE" }),
      ],
      [],
    );
    const { projects, tasks } = await loadOpenTasks();
    expect(projects.map((p) => p.id)).toEqual(["work"]);
    expect(tasks.map((t) => t.id)).toEqual(["t-work"]);
  });
});
