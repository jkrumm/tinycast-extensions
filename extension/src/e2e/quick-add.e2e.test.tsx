import { describe, it, expect, vi, beforeEach } from "vitest";
import React, { act } from "react";
import { Action, Form } from "@raycast/api";
import { renderCommand, waitFor } from "./render";
import { __setPreferenceOverrides, __toasts } from "./raycast-fake";
import { TickTickTask } from "../ticktick/types";

const getProjects = vi.fn();
const createTask = vi.fn(async (data: object) => data);
const updateTask = vi.fn(async (_id: string, data: object) => data);
vi.mock("../ticktick/client", () => ({
  client: {
    getProjects: () => getProjects(),
    createTask: (data: object) => createTask(data),
    updateTask: (id: string, data: object) => updateTask(id, data),
  },
}));

import QuickAdd from "../quick-add";
import EditTask from "../ticktick/edit-task";

async function submit(preference: string, loaded = true) {
  __setPreferenceOverrides({ defaultProjectId: preference });
  const renderer = await renderCommand(<QuickAdd />);
  if (loaded)
    await waitFor(
      () => renderer.root.findByType(Form).props.isLoading === false,
    );
  await act(async () => {
    renderer.root.findByType(Form.TextField).props.onChange("call the dentist");
  });
  const shown = renderer.root
    .findAllByType(Form.Description)
    .find((d) => d.props.title === "Projekt")!.props.text;
  await act(async () => {
    renderer.root.findByType(Action).props.onAction();
  });
  return { shown, sent: createTask.mock.calls[0][0] as { projectId?: string } };
}

describe("quick-add target list", () => {
  beforeEach(() => {
    createTask.mockClear();
    getProjects.mockReset();
    getProjects.mockResolvedValue([{ id: "p1", name: "HomeLab" }]);
  });

  it.each(["", "closed-list"])(
    "preference %j sends no projectId and shows Inbox",
    async (preference) => {
      const { shown, sent } = await submit(preference);
      expect(shown).toBe("Inbox");
      expect(sent.projectId).toBeUndefined();
    },
  );

  it("sends a preference the list holds", async () => {
    const { shown, sent } = await submit("p1");
    expect(shown).toBe("HomeLab");
    expect(sent.projectId).toBe("p1");
  });

  it("sends the preference before the list has loaded", async () => {
    getProjects.mockReturnValue(new Promise(() => {}));
    const { sent } = await submit("p9", false);
    expect(sent.projectId).toBe("p9");
  });
});

// A request that stays open until the test answers it.
function pending() {
  let answer!: () => void;
  let fail!: () => void;
  const promise = new Promise<object>((resolve, reject) => {
    answer = () => resolve({ title: "call the dentist" });
    fail = () => reject(new Error("ECONNRESET"));
  });
  return { promise, answer: () => answer(), fail: () => fail() };
}

describe("quick-add submit", () => {
  beforeEach(() => {
    createTask.mockClear();
    getProjects.mockReset();
    getProjects.mockResolvedValue([]);
  });

  async function filled() {
    const renderer = await renderCommand(<QuickAdd />);
    await act(async () => {
      renderer.root
        .findByType(Form.TextField)
        .props.onChange("call the dentist");
    });
    const press = () => void renderer.root.findByType(Action).props.onAction();
    return { renderer, press };
  }

  it("creates one task for two presses before the first answer", async () => {
    const request = pending();
    createTask.mockReturnValueOnce(request.promise);
    const { renderer, press } = await filled();
    await act(async () => {
      press();
      press();
    });
    expect(renderer.root.findByType(Form).props.isLoading).toBe(true);
    await act(async () => press());
    expect(createTask).toHaveBeenCalledTimes(1);
    await act(async () => request.answer());
    expect(renderer.root.findByType(Form).props.isLoading).toBe(false);
  });

  it("says that changed text waits for the running submit", async () => {
    const request = pending();
    createTask.mockReturnValueOnce(request.promise);
    const { renderer, press } = await filled();
    await act(async () => press());
    await act(async () => {
      renderer.root.findByType(Form.TextField).props.onChange("call the vet");
    });
    await act(async () => press());
    expect(createTask).toHaveBeenCalledTimes(1);
    expect(__toasts.at(-1)).toMatchObject({
      style: "failure",
      title: "Moment, die letzte Änderung läuft noch",
    });
    await act(async () => request.answer());
  });

  it("keeps the text after a failure and submits again", async () => {
    const request = pending();
    createTask.mockReturnValueOnce(request.promise);
    const { renderer, press } = await filled();
    await act(async () => press());
    await act(async () => request.fail());
    expect(renderer.root.findByType(Form).props.isLoading).toBe(false);
    expect(renderer.root.findByType(Form.TextField).props.value).toBe(
      "call the dentist",
    );
    await act(async () => press());
    expect(createTask).toHaveBeenCalledTimes(2);
  });
});

describe("edit-task submit", () => {
  const values = {
    title: "call the dentist",
    content: "",
    priority: "0",
    dueDate: null,
  };

  beforeEach(() => {
    updateTask.mockClear();
  });

  async function opened() {
    const task = { id: "t1", projectId: "p1", title: "call" } as TickTickTask;
    const renderer = await renderCommand(<EditTask task={task} />);
    const press = (changes: object = {}) =>
      void renderer.root
        .findByType(Action.SubmitForm)
        .props.onSubmit({ ...values, ...changes });
    return { renderer, press };
  }

  it("saves once for two presses before the first answer", async () => {
    const request = pending();
    updateTask.mockReturnValueOnce(request.promise);
    const { renderer, press } = await opened();
    await act(async () => {
      press();
      press();
    });
    expect(renderer.root.findByType(Form).props.isLoading).toBe(true);
    expect(updateTask).toHaveBeenCalledTimes(1);
    await act(async () => request.answer());
  });

  it("says that changed values wait for the running save", async () => {
    const request = pending();
    updateTask.mockReturnValueOnce(request.promise);
    const { press } = await opened();
    await act(async () => press());
    await act(async () => press({ title: "call the vet" }));
    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(__toasts.at(-1)?.title).toBe(
      "Moment, die letzte Änderung läuft noch",
    );
    await act(async () => request.answer());
  });

  it("saves again after a failure", async () => {
    const request = pending();
    updateTask.mockReturnValueOnce(request.promise);
    const { renderer, press } = await opened();
    await act(async () => press());
    await act(async () => request.fail());
    expect(renderer.root.findByType(Form).props.isLoading).toBe(false);
    await act(async () => press());
    expect(updateTask).toHaveBeenCalledTimes(2);
  });
});
