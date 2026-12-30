import {
  Action,
  ActionPanel,
  Form,
  showHUD,
  showToast,
  Toast,
  popToRoot,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState, useMemo } from "react";
import { prefs } from "./lib/argo";
import { client } from "./ticktick/client";
import { defaultTarget } from "./ticktick/target";
import { parse } from "./ticktick/parse";
import { formatDue, priorityLabel } from "./ticktick/format";
import { stamped } from "./lib/freshness";
import { useOnce } from "./lib/use-once";
import { showStillRunning } from "./ticktick/still-running";

export default function QuickAdd() {
  const [input, setInput] = useState("");
  const [note, setNote] = useState("");
  const once = useOnce();

  const {
    data: projectsData,
    isLoading,
    error: projectsError,
  } = useCachedPromise(() => stamped(client.getProjects), [], {
    keepPreviousData: true,
    onError: () => {},
  });
  const projects = projectsData?.data ?? [];
  const defaultProjectId = defaultTarget(
    prefs().defaultProjectId,
    projectsData?.data,
  );

  const parsed = useMemo(() => parse(input, projects), [input, projects]);

  const projectId = parsed.project?.id ?? defaultProjectId;
  const projectName = projectId
    ? (projects.find((p) => p.id === projectId)?.name ?? "—")
    : "Inbox";

  const dateLabel = parsed.dueDate
    ? (formatDue(parsed.dueDate.toISOString()) ??
      parsed.dueDate.toLocaleDateString("de-DE", {
        day: "numeric",
        month: "long",
      }))
    : null;

  async function handleSubmit() {
    const title = parsed.title.trim() || input.trim();
    if (!title) {
      await showToast({ style: Toast.Style.Failure, title: "Titel fehlt" });
      return;
    }
    try {
      await client.createTask({
        title,
        projectId,
        dueDate: parsed.dueDate
          ? parsed.dueDate.toLocaleDateString("sv-SE", {
              timeZone: "Europe/Berlin",
            })
          : undefined,
        timeZone: "Europe/Berlin",
        priority:
          parsed.priority > 0 ? (parsed.priority as 1 | 3 | 5) : undefined,
        content: note.trim() || undefined,
      });
      await showHUD(`Hinzugefügt: ${title}`);
      await popToRoot();
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Fehler",
        message: String(e),
      });
    }
  }

  async function submit() {
    const intent = JSON.stringify([input, note]);
    if (!(await once.run(handleSubmit, { intent }))) await showStillRunning();
  }

  return (
    <Form
      navigationTitle="Aufgabe hinzufügen"
      isLoading={once.busy || isLoading}
      actions={
        <ActionPanel>
          <Action title="Aufgabe Hinzufügen" onAction={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="input"
        title="Aufgabe"
        placeholder="#HomeLab morgen !m Carpe diem"
        value={input}
        onChange={setInput}
        autoFocus
      />

      <Form.Separator />

      <Form.Description
        title="Projekt"
        text={`${projectName}${projectsError ? " (offline)" : ""}`}
      />
      <Form.Description title="Datum" text={dateLabel ?? "—"} />
      <Form.Description
        title="Priorität"
        text={parsed.priority > 0 ? priorityLabel(parsed.priority) : "—"}
      />

      <Form.Separator />

      <Form.TextArea
        id="note"
        title="Beschreibung"
        placeholder="Weitere Details..."
        value={note}
        onChange={setNote}
      />
    </Form>
  );
}
