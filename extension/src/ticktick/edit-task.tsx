import {
  Action,
  ActionPanel,
  Form,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { client } from "./client";
import { editPatch, EditValues } from "./edit";
import { TickTickTask } from "./types";
import { priorityLabel } from "./format";
import { useOnce } from "../lib/use-once";
import { showStillRunning } from "./still-running";

interface Props {
  task: TickTickTask;
  onDone?: () => void;
}

export default function EditTask({ task, onDone }: Props) {
  const { pop } = useNavigation();
  const once = useOnce();

  async function handleSubmit(values: EditValues) {
    if (!values.title.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Titel erforderlich",
      });
      return;
    }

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
    }
  }

  async function submit(values: EditValues) {
    const intent = JSON.stringify(values);
    if (!(await once.run(() => handleSubmit(values), { intent })))
      await showStillRunning();
  }

  return (
    <Form
      navigationTitle="Aufgabe bearbeiten"
      isLoading={once.busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Speichern" onSubmit={submit} />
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
