import { TickTickTask } from "./types";

export interface EditValues {
  title: string;
  content: string;
  priority: string;
  dueDate: Date | null;
}

const berlinDay = (date: Date) =>
  date.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

// The update the edit form sends. The picker holds a day only, so an unchanged
// day is left out: argo turns a sent dueDate into an all-day task.
export function editPatch(
  task: TickTickTask,
  values: EditValues,
): Partial<TickTickTask> {
  const before = task.dueDate ? berlinDay(new Date(task.dueDate)) : null;
  const picked = values.dueDate ? berlinDay(values.dueDate) : null;
  return {
    title: values.title.trim(),
    content: values.content.trim(),
    priority: Number(values.priority) as TickTickTask["priority"],
    projectId: task.projectId,
    ...(picked !== before && { dueDate: picked }),
  };
}
