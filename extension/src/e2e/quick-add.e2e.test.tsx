import { describe, it, expect, vi, beforeEach } from "vitest";
import React, { act } from "react";
import { Action, Form } from "@raycast/api";
import { renderCommand, waitFor } from "./render";
import { __setPreferenceOverrides } from "./raycast-fake";

const getProjects = vi.fn();
const createTask = vi.fn(async (data: object) => data);
vi.mock("../ticktick/client", () => ({
  client: {
    getProjects: () => getProjects(),
    createTask: (data: object) => createTask(data),
  },
}));

import QuickAdd from "../quick-add";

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
