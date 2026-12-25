import {
  Action,
  ActionPanel,
  Form,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { client } from "./client";
import { editPatch, EditValues } from "./edit";
import { TickTickTask } from "./types";
import { priorityLabel } from "./format";

interface Props {
  task: TickTickTask;
  onDone?: () => void;
}

export default function EditTask({ task, onDone }: Props) {
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(values: EditValues) {
    if (!values.title.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Titel erforderlich",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const saved = await client.updateTask(task.id, editPatch(task, values));
      await showHUD(`Aktualisiert: ${saved.title}`);
      onDone?.();
      pop();
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Fehler",
        message: String(e),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      navigationTitle="Aufgabe bearbeiten"
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Speichern" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Titel"
        placeholder="Was ist zu tun?"
        defaultValue={task.title}
        autoFocus
      />

      <Form.TextArea
        id="content"
        title="Notizen"
        placeholder="Details, Links oder Kontext… (Markdown)"
        defaultValue={task.content ?? ""}
        enableMarkdown
      />

      <Form.Separator />

      <Form.Dropdown
        id="priority"
        title="Priorität"
        defaultValue={String(task.priority ?? 0)}
      >
        {([0, 1, 3, 5] as const).map((p) => (
          <Form.Dropdown.Item
            key={p}
            value={String(p)}
            title={priorityLabel(p)}
          />
        ))}
      </Form.Dropdown>

      <Form.DatePicker
        id="dueDate"
        title="Fälligkeit"
        type={Form.DatePicker.Type.Date}
        defaultValue={task.dueDate ? new Date(task.dueDate) : null}
      />
    </Form>
  );
}
