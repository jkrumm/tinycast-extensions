import { client as defaultClient } from "./client";
import { TickTickProject, TickTickProjectData, TickTickTask } from "./types";

export interface OpenTasksResult {
  projects: TickTickProject[];
  tasks: TickTickTask[];
}

type TickTickClient = Pick<
  typeof defaultClient,
  "getProjects" | "getProjectData"
>;

// Shared by every command that needs "all open tasks across every project" —
// my-tasks and ticktick-menu-bar. Accepts a client override for tests.
export async function loadOpenTasks(
  ticktickClient: TickTickClient = defaultClient,
): Promise<OpenTasksResult> {
  const projects = await ticktickClient.getProjects();
  const [inbox, ...results] = await Promise.all(
    ["inbox", ...projects.map((p) => p.id)].map((id) =>
      ticktickClient.getProjectData(id),
    ),
  );
  const open = (data: TickTickProjectData) =>
    (data.tasks ?? []).filter((t) => t.status === 0);
  const inboxTasks = open(inbox);
  const tasks = [...results.flatMap(open), ...inboxTasks];
  return {
    projects: inboxTasks.length
      ? [...projects, inboxProject(inboxTasks[0].projectId)]
      : projects,
    tasks,
  };
}

// The inbox has no entry in the project list; its tasks carry its real id.
function inboxProject(id: string): TickTickProject {
  return {
    id,
    name: "Inbox",
    color: "",
    sortOrder: 0,
    closed: false,
    groupId: null,
    viewMode: null,
    permission: "write",
    kind: "TASK",
  };
}
