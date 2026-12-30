import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { ReactTestRenderer } from "react-test-renderer";
import { LocalStorage, MenuBarExtra } from "@raycast/api";
import { renderCommand, waitFor } from "./render";
import { statusCacheFixture } from "../home/fixtures";

// A menu bar item has no cache to read: using one fails the render.
vi.mock("@raycast/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@raycast/utils")>()),
  useCachedPromise: () => {
    throw new Error("useCachedPromise in a menu bar item");
  },
}));
// The CLI never answers: the load stays running.
vi.mock("child_process", () => ({ execFile: () => {} }));

import HomeMenuBar from "../home-menu-bar";

let renderer: ReactTestRenderer | null = null;
afterEach(() => renderer?.unmount());

describe("home menu bar", () => {
  it("shows the last value from LocalStorage while a load runs", async () => {
    const now = Date.now();
    await LocalStorage.setItem(
      "home-status",
      JSON.stringify(statusCacheFixture(now)),
    );
    await LocalStorage.setItem(
      "home-cache",
      JSON.stringify({
        scenes: [{ id: "s1", name: "Evening" }],
        fetchedAt: now,
      }),
    );

    renderer = await renderCommand(<HomeMenuBar />);
    const titles = () =>
      renderer!.root
        .findAllByType(MenuBarExtra.Item)
        .map((item) => item.props.title as string);
    await waitFor(() => titles().includes("Evening"));

    const bar = renderer.root.findByType(MenuBarExtra);
    expect(bar.props.title).toContain("21.9");
    expect(bar.props.isLoading).toBe(true);
    expect(titles()).not.toContain("No reading yet");
  });
});
