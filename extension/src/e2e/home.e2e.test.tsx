import { describe, it, expect, vi, beforeEach } from "vitest";
import React, { act } from "react";
import { Action, List } from "@raycast/api";
import { renderCommand, waitFor } from "./render";
import { HomeCache, StatusCache } from "../home/types";

const cache: HomeCache = {
  scenes: [
    { id: "A1", name: "Chill", rooms: ["Wohnzimmer"], actionCount: 29 },
    { id: "B2", name: "Aus", rooms: [], actionCount: 3 },
  ],
  doctor: {
    total: 28,
    unreachable: [
      { name: "Bildschirm", room: "Wohnzimmer", manufacturer: null },
    ],
    lowBattery: [{ name: "Treppe", room: "Schlafzimmer", battery: 1 }],
  },
  devices: [
    {
      ids: ["X1"],
      name: "Christmas",
      room: "Wohnzimmer",
      on: false,
      brightness: null,
      dimmable: false,
      reachable: true,
    },
    {
      ids: ["E1", "E2"],
      name: "Esstisch",
      room: "Wohnzimmer",
      on: true,
      brightness: 70,
      dimmable: true,
      reachable: true,
    },
  ],
  fetchedAt: 1,
};

const statusCache: StatusCache = {
  status: {
    climate: {
      sensor: "Eve",
      reachable: true,
      temperatureC: 21.9,
      humidityPct: 42,
      batteryPct: 100,
    },
    namiHome: true,
    someoneHome: true,
  },
  fetchedAt: Date.now(),
  climateAt: Date.now(),
};

const refreshMock = vi.fn<() => Promise<HomeCache>>();
const statusMock = vi.fn<() => Promise<StatusCache>>();
const namiMock = vi.fn<(home: boolean) => Promise<void>>();
const triggerMock = vi.fn<(id: string) => Promise<void>>();
const powerMock = vi.fn<(ids: string[], on: boolean) => Promise<void>>();
vi.mock("../home/run", () => ({
  localStorageHome: { read: () => Promise.resolve(null) },
  localStorageStatus: { read: () => Promise.resolve(null) },
  refreshStatus: () => statusMock(),
  loadClimate: () => Promise.resolve({ status: null, points: [], at: 0 }),
  namiPresence: (home: boolean) => namiMock(home),
  refreshHome: () => refreshMock(),
  triggerScene: (id: string) => triggerMock(id),
  setPower: (ids: string[], on: boolean) => powerMock(ids, on),
  setBrightness: () => Promise.resolve(),
}));

import Home from "../home";

describe("home command", () => {
  beforeEach(() => {
    refreshMock.mockReset();
    triggerMock.mockReset();
    statusMock.mockReset();
    namiMock.mockReset();
    namiMock.mockResolvedValue(undefined);
    statusMock.mockResolvedValue(statusCache);
    triggerMock.mockResolvedValue(undefined);
    powerMock.mockReset();
    powerMock.mockResolvedValue(undefined);
  });

  it("renders Status, Lights, scenes and the Needs attention section", async () => {
    refreshMock.mockResolvedValue(cache);
    const renderer = await renderCommand(<Home />);
    await waitFor(
      () =>
        renderer.root.findByType(List).props.isLoading === false &&
        renderer.root
          .findAllByType(List.Section)
          .some((s) => s.props.title === "Status"),
    );
    expect(
      renderer.root.findAllByType(List.Section).map((s) => s.props.title),
    ).toEqual(["Status", "Lights", "Scenes", "Needs attention"]);
    expect(
      renderer.root.findAllByType(List.Item).map((i) => i.props.title),
    ).toEqual([
      "21.9° · 42%",
      "Nami is home",
      "Someone home: yes",
      "Christmas",
      "Esstisch",
      "Chill",
      "Aus",
      "Bildschirm",
      "Treppe",
    ]);
  });

  it("turns a light on from the Lights section", async () => {
    refreshMock.mockResolvedValue(cache);
    const renderer = await renderCommand(<Home />);
    await waitFor(() =>
      renderer.root
        .findAllByType(List.Item)
        .some((i) => i.props.title === "Christmas"),
    );
    const christmas = renderer.root
      .findAllByType(List.Item)
      .find((i) => i.props.title === "Christmas")!;
    christmas
      .findAllByType(Action)
      .find((a) => a.props.title === "Toggle Power")!
      .props.onAction();
    await waitFor(() => powerMock.mock.calls.length > 0);
    expect(powerMock).toHaveBeenCalledWith(["X1"], true);
  });

  it("toggles Nami to the opposite state", async () => {
    refreshMock.mockResolvedValue(cache);
    const renderer = await renderCommand(<Home />);
    await waitFor(() =>
      renderer.root
        .findAllByType(List.Item)
        .some((i) => i.props.title === "Nami is home"),
    );
    const nami = renderer.root
      .findAllByType(List.Item)
      .find((i) => i.props.title === "Nami is home")!;
    await nami
      .findAllByType(Action)
      .find((a) => a.props.title === "Nami Comes Along")!
      .props.onAction();
    expect(namiMock).toHaveBeenCalledWith(false);
  });

  it("triggers a scene by id", async () => {
    refreshMock.mockResolvedValue(cache);
    const renderer = await renderCommand(<Home />);
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );
    const chill = renderer.root
      .findAllByType(List.Item)
      .find((i) => i.props.title === "Chill")!;
    await chill
      .findAllByType(Action)
      .find((a) => a.props.title === "Trigger Scene")!
      .props.onAction();
    expect(triggerMock).toHaveBeenCalledWith("A1");
  });

  it("shows the friendly error when nothing is cached and refresh fails", async () => {
    refreshMock.mockRejectedValue(new Error("home: HomeClaw unreachable"));
    const renderer = await renderCommand(<Home />);
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );
    const empty = renderer.root.findByType(List.EmptyView);
    expect(empty.props.description).toMatch(/mini online/);
  });

  const item = (
    renderer: Awaited<ReturnType<typeof renderCommand>>,
    title: string,
  ) =>
    renderer.root
      .findAllByType(List.Item)
      .find((i) => i.props.title === title)!;

  it("puts the row back when a light write and the refresh both fail", async () => {
    refreshMock.mockResolvedValueOnce(cache);
    refreshMock.mockRejectedValue(new Error("home: HomeClaw unreachable"));
    powerMock.mockRejectedValue(new Error("home: HomeClaw unreachable"));
    const renderer = await renderCommand(<Home />);
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );
    const before = item(renderer, "Christmas").props.accessories;
    await act(async () => {
      item(renderer, "Christmas")
        .findAllByType(Action)
        .find((a) => a.props.title === "Toggle Power")!
        .props.onAction();
    });
    await waitFor(() => refreshMock.mock.calls.length === 2);
    expect(item(renderer, "Christmas").props.accessories).toEqual(before);
  });

  it("refreshes the lamps after a scene", async () => {
    refreshMock.mockResolvedValue(cache);
    const renderer = await renderCommand(<Home />);
    await waitFor(
      () => renderer.root.findByType(List).props.isLoading === false,
    );
    await act(async () => {
      await item(renderer, "Chill")
        .findAllByType(Action)
        .find((a) => a.props.title === "Trigger Scene")!
        .props.onAction();
    });
    expect(refreshMock).toHaveBeenCalledTimes(2);
  });
});
