import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { Grid } from "@raycast/api";
import { renderCommand, waitFor } from "./render";
import { TickTickTask, TickTickProject } from "../ticktick/types";
import { UsageQuota } from "../usage/types";
import { RouterStatus } from "../netgear/types";
import { SpeedTestRecord } from "../speed-test/types";
import { BatterySnapshot } from "../battery/types";

vi.mock("../ticktick/load", () => ({
  loadOpenTasks: (): Promise<{
    projects: TickTickProject[];
    tasks: TickTickTask[];
  }> => Promise.resolve({ projects: [], tasks: [] }),
}));
vi.mock("../usage/quota", () => ({
  getQuota: (): Promise<UsageQuota> =>
    Promise.resolve({
      five_hour: { utilization: 12, resets_at_epoch: null },
      seven_day: { utilization: 30, resets_at_epoch: null },
      fetched_at: Date.now() / 1000,
    }),
}));
vi.mock("../usage/iu-budget", async () => {
  const actual =
    await vi.importActual<typeof import("../usage/iu-budget")>(
      "../usage/iu-budget",
    );
  return {
    ...actual,
    loadIuBudget: () => Promise.resolve({ kind: "missing" }),
  };
});
vi.mock("../netgear/session", () => ({
  getClient: (): Promise<{ getStatus: () => Promise<Partial<RouterStatus>> }> =>
    Promise.reject(new Error("no router in this environment")),
}));
vi.mock("../speed-test/history", () => ({
  loadHistory: (): Promise<SpeedTestRecord[]> => Promise.resolve([]),
}));
vi.mock("../battery/collect", () => ({
  collectBatterySnapshot: (): Promise<BatterySnapshot> =>
    Promise.reject(new Error("batt: command not found")),
}));

// The printer tile must never reach the real queue from a test.
vi.mock("../print/view-run", () => ({
  loadPrinter: () =>
    Promise.resolve({ ok: false, message: "No printer in this environment" }),
}));

// The scan tile must never reach the real paper from a test.
vi.mock("../scan/view-run", () => ({
  loadScan: () =>
    Promise.resolve({ ok: false, message: "No scanner in this environment" }),
}));

vi.mock("../shortcuts/load", () => ({
  loadHotkeyCount: (): Promise<number> => Promise.resolve(16),
}));

import Hub from "../hub";

describe("hub command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders one tile per command and shows Offline for a failing loader", async () => {
    const renderer = await renderCommand(<Hub />);
    await waitFor(() => renderer.root.findAllByType(Grid.Item).length === 13);

    const offline = () =>
      renderer.root.findAllByType(Grid.Item).filter((tile) =>
        Buffer.from((tile.props.content as string).split(/[,?]/)[1], "base64")
          .toString("utf8")
          .includes(">Offline<"),
      );
    await waitFor(() => offline().length === 3);
    // The netgear and battery loaders reject; the printer's reports it itself.
    expect(
      offline().map(
        (tile) =>
          (
            tile.props.actions as {
              props: { children: { props: { title: string } } };
            }
          ).props.children.props.title,
      ),
    ).toEqual(["Open Netgear", "Open Battery", "Open Printer"]);

    const tiles = renderer.root.findAllByType(Grid.Item);
    expect(tiles).toHaveLength(13);
    expect(
      tiles.map(
        (tile) =>
          (
            tile.props.actions as {
              props: { children: { props: { title: string } } };
            }
          ).props.children.props.title,
      ),
    ).toEqual([
      "Open Tasks",
      "Open Add Task",
      "Open Claude Usage",
      "Open Netgear",
      "Open Speed Test",
      "Open Battery",
      "Open Van Power",
      "Open Shortcuts",
      "Open Home",
      "Open Spotify",
      "Open Scan",
      "Open Documents",
      "Open Printer",
    ]);
    // Every tile's content is a data: URI SVG — as long as it doesn't throw
    // building that, the harness has already done its job; a failing loader
    // should still produce a valid tile.
    for (const tile of tiles) {
      expect(tile.props.content as string).toMatch(/^data:image\/svg\+xml/);
    }
  });
});
