import { describe, it, expect, vi } from "vitest";
import React from "react";
import { MenuBarExtra } from "@raycast/api";
import { renderCommand, waitFor } from "./render";

vi.mock("../ticktick/load", () => ({
  loadOpenTasks: () => Promise.reject(new Error("ECONNREFUSED")),
}));

import MenuBar from "../ticktick-menu-bar";

describe("ticktick menu bar", () => {
  it("shows that TickTick was not reachable instead of All clear", async () => {
    const renderer = await renderCommand(<MenuBar />);
    await waitFor(
      () => renderer.root.findByType(MenuBarExtra).props.isLoading === false,
    );
    const titles = renderer.root
      .findAllByType(MenuBarExtra.Item)
      .map((i) => String(i.props.title));
    expect(titles).toContain("TickTick not reachable");
    expect(titles.join()).not.toContain("All clear");
  });
});
