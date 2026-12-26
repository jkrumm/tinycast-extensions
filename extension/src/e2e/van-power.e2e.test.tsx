import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { act } from "react";
import { Action, Detail, LocalStorage, environment } from "@raycast/api";
import { existsSync, readFileSync, rmSync } from "fs";
import {
  parseCaptureLog,
  parseVictronReadLog,
  summariseVictronReads,
} from "../van/capture-log";
import { join } from "path";
import {
  renderCommand,
  waitFor,
  assertNoBadSubstrings,
  imageSvg,
} from "./render";
import { HelperResult } from "../van/types";
import { VictronAllResult } from "../van/victron-trends";
import {
  HELPER_BATTERY_BUSY,
  HELPER_BLUETOOTH_OFF,
  HELPER_FULL,
  HELPER_NO_KEY,
  fixtureSamples,
  fixtureVictronAll,
  simulateVan,
} from "../van/fixtures";
import { saveVanHistory } from "../van/storage";
import { PAUSED_FILE, HISTORY_FILE } from "../van/store";
import { clearVanState, vanStatePath } from "../van/test-env";
import {
  appendCaptureLog,
  appendTrendsLog,
  trendsLogLine,
} from "../van/capture-log";

const readMock =
  vi.fn<() => Promise<{ helper: HelperResult; keyMissing: boolean }>>();
const historyMock =
  vi.fn<
    (opts?: {
      sinceMs?: number;
      history?: boolean;
    }) => Promise<VictronAllResult>
  >();
vi.mock("../van/run", () => ({
  readVan: () => readMock(),
  runVictronAll: (opts?: { sinceMs?: number; history?: boolean }) =>
    historyMock(opts),
}));

import VanPower from "../van-power";

const DATA_URI = /data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/g;

// A base64 blob can contain "NaN" by chance, so assert on the markdown with
// the images stripped and on each decoded SVG separately.
function assertClean(markdown: string, context: string): void {
  assertNoBadSubstrings(markdown.replace(DATA_URI, "data:"), context);
  for (const [, base64] of markdown.matchAll(DATA_URI)) {
    assertNoBadSubstrings(
      Buffer.from(base64, "base64").toString("utf8"),
      `${context} (svg)`,
    );
  }
}

async function open() {
  const renderer = await renderCommand(<VanPower />);
  // Both the live read and the (later) history read must have settled.
  await waitFor(
    () => renderer.root.findByType(Detail).props.isLoading === false,
  );
  return renderer;
}

const markdownOf = (r: Awaited<ReturnType<typeof open>>) =>
  r.root.findByType(Detail).props.markdown as string;

describe("van power command", () => {
  beforeEach(async () => {
    readMock.mockReset();
    historyMock.mockReset();
    historyMock.mockResolvedValue(fixtureVictronAll(Date.now()));
    clearVanState();
    await LocalStorage.clear();
    for (const file of ["van-log.jsonl", "van-trends.jsonl"]) {
      rmSync(join(environment.supportPath, file), { force: true });
    }
  });

  it("renders just the status panel from a live read — every number once, no table, no warnings", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    const markdown = markdownOf(await open());
    expect(markdown).not.toContain("|"); // nothing left to tabulate
    expect(markdown).not.toContain("⚠️"); // healthy pack: no spread/temperature line
    expect(markdown).not.toContain("Metrics");
    const panel = imageSvg(markdown, "Status");
    for (const expected of [
      "BATTERY",
      "98",
      "SOLAR",
      "19",
      "−12.8 A · empty in ~15h · 13.71 V",
      "Absorption · 30 Wh today",
    ]) {
      expect(panel).toContain(`>${expected}<`);
    }
    assertClean(markdown, "van live read");
  });

  it("headline chart: the battery % estimated from the Victron trends (anchored to our reading) over the solar trend, from the real capture", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    const markdown = markdownOf(await open());
    const chart = imageSvg(markdown, "Charge");
    expect(chart).toContain(">Solar<");
    expect(chart).toContain(
      ">Battery · estimated from charge/discharge, ● measured<",
    );
    expect(chart).toContain("raycast-yellow");
    expect(chart).not.toContain("Battery V");
    expect(chart).toContain("20% low");
    expect(chart).not.toContain("readings so far");
    expect(markdown).not.toContain("readings so far");
    assertClean(markdown, "van charge chart");
  });

  it("shows the Victron's yield bars with its heading — and nothing else from the history", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    const markdown = markdownOf(await open());
    expect(markdown).toMatch(
      /### Solar yield · last 14 days · [\d.]+ kWh in 30 days/,
    );
    expect(markdown).not.toContain("voltage");
    expect(imageSvg(markdown, "Yield")).toContain("avg ");
    expect(markdown.match(DATA_URI)).toHaveLength(4); // panel + charge + yield + consumption
    assertClean(markdown, "van with victron history");
  });

  it("starts the history read only after the live read has finished", async () => {
    const order: string[] = [];
    let finishLive: (v: {
      helper: HelperResult;
      keyMissing: boolean;
    }) => void = () => {};
    readMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          order.push("live:start");
          finishLive = (v) => {
            order.push("live:end");
            resolve(v);
          };
        }),
    );
    historyMock.mockImplementation(async () => {
      order.push("history:start");
      return fixtureVictronAll(Date.now());
    });
    // Not `open()`: left running beside `waitFor`, its `act()` overlaps this
    // one's, the render never settles and every later test fails with it.
    const renderer = await renderCommand(<VanPower />);
    await waitFor(() => order.includes("live:start"));
    await new Promise((r) => setTimeout(r, 30));
    expect(order).toEqual(["live:start"]); // history waits
    await act(async () => {
      finishLive({ helper: HELPER_FULL, keyMissing: false });
    });
    await waitFor(
      () => renderer.root.findByType(Detail).props.isLoading === false,
    );
    expect(order).toEqual(["live:start", "live:end", "history:start"]);
  });

  it("a failing history read never breaks the view: quiet one-liner, rest intact", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    historyMock.mockRejectedValue(new Error("van-ble exited 1"));
    const markdown = markdownOf(await open());
    expect(markdown).toContain(
      "_Victron history unavailable (van-ble exited 1)_",
    );
    expect(markdown).not.toContain("### Solar yield");
    expect(imageSvg(markdown, "Status")).toContain("−12.8 A");
    assertClean(markdown, "van history failure");
  });

  it("every open tops the Victron cache up incrementally; the daily history is read once", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    await open();
    expect(historyMock).toHaveBeenLastCalledWith({
      sinceMs: undefined,
      history: true,
    });
    await open();
    expect(historyMock).toHaveBeenCalledTimes(2);
    expect(historyMock).toHaveBeenLastCalledWith({
      sinceMs: expect.any(Number),
      history: false,
    });
  });

  it("paints the cached charts on the first frame, before the live read finishes", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    await open(); // fills the cache
    let finishLive: (v: {
      helper: HelperResult;
      keyMissing: boolean;
    }) => void = () => {};
    readMock.mockImplementation(
      () => new Promise((resolve) => (finishLive = resolve)),
    );
    historyMock.mockClear();
    const renderer = await renderCommand(<VanPower />);
    await waitFor(() => markdownOf(renderer).includes("![Charge"));
    const markdown = markdownOf(renderer);
    expect(markdown).toContain("_Reading Bluetooth… (up to 15 s)_");
    expect(markdown).toContain("![Yield");
    expect(markdown).toMatch(/_Victron data updated .* · reading Victron…_/);
    expect(historyMock).not.toHaveBeenCalled(); // still waiting for the live read
    await act(async () => {
      finishLive({ helper: HELPER_FULL, keyMissing: false });
    });
    await waitFor(
      () => renderer.root.findByType(Detail).props.isLoading === false,
    );
    expect(historyMock).toHaveBeenCalledTimes(1);
  });

  it("leaves the estimator-tuning logs behind: one capture line per open, the Victron trends at native resolution", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    await open();
    const logPath = join(environment.supportPath, "van-log.jsonl");
    const first = parseCaptureLog(readFileSync(logPath, "utf8"));
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      ective: { soc: 98, capacityAh: expect.any(Number) },
      victron: { pvW: 19, state: "Absorption" },
    });
    // the open writes its reading at once, provisionally "stale-trends"…
    const raw = readFileSync(logPath, "utf8");
    expect(raw).toContain('"estimateReason":"stale-trends"');
    // …and the Victron read, once it has merged the day's charger current in,
    // replaces that with the real prediction (here: none — no earlier reading)
    expect(raw).toContain('"estimateUpdate"');
    expect(first[0].estimateReason).not.toBe("stale-trends");
    const trendsPath = join(environment.supportPath, "van-trends.jsonl");
    expect(existsSync(trendsPath)).toBe(true);
    expect(readFileSync(trendsPath, "utf8")).toContain('"A":[[');

    // the second open is judged against the first reading + the cached trends
    await open();
    const second = parseCaptureLog(readFileSync(logPath, "utf8"));
    expect(second).toHaveLength(2);
    expect(typeof second[1].estimateAtT).toBe("number");
    // …and every Victron read leaves its start and its outcome next to them
    const reads = summariseVictronReads(
      parseVictronReadLog(readFileSync(logPath, "utf8")),
    );
    expect(reads.map((r) => r.outcome)).toEqual(["done", "done"]);
  });

  it("a Victron read that never lands leaves the reading's live prediction as stale-trends, not a misleading number", async () => {
    historyMock.mockRejectedValue(new Error("victron-connect-failed"));
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    await open();
    const entries = parseCaptureLog(
      readFileSync(join(environment.supportPath, "van-log.jsonl"), "utf8"),
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      estimateAtT: null,
      estimateReason: "stale-trends",
    });
  });

  it("appends a sample to the stored history on every open", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    await open();
    const stored = JSON.parse(readFileSync(vanStatePath(HISTORY_FILE), "utf8"));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ soc: 98, pvW: 19 });
  });

  it("the first open moves the old LocalStorage state into the files and keeps a paused sampler paused", async () => {
    const samples = fixtureSamples(Date.now() - 3_600_000, 3);
    await LocalStorage.setItem("van-history", JSON.stringify(samples));
    await LocalStorage.setItem(
      "van-sampler",
      JSON.stringify({ paused: true, lastRunAt: 1 }),
    );
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    const renderer = await open();
    const stored = JSON.parse(readFileSync(vanStatePath(HISTORY_FILE), "utf8"));
    expect(stored).toHaveLength(4); // the migrated ring + this open's reading
    expect(existsSync(vanStatePath(PAUSED_FILE))).toBe(true);
    expect(markdownOf(renderer)).toContain("_Background sampling paused_");
    expect(await LocalStorage.allItems()).toEqual({});
  });

  it("anchors the estimate to many stored readings", async () => {
    await saveVanHistory(fixtureSamples(Date.now() - 3_600_000, 12));
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    const markdown = markdownOf(await open());
    expect(markdown.match(DATA_URI)).toHaveLength(4); // panel + charge + yield + consumption
    expect(imageSvg(markdown, "Charge")).toContain(">Battery ·");
    assertClean(markdown, "van with history");
  });

  it("without a Victron trend the charge needs 6+ readings; otherwise no chart and no placeholder", async () => {
    historyMock.mockRejectedValue(new Error("van-ble exited 1"));
    await saveVanHistory(fixtureSamples(Date.now() - 3_600_000, 4));
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    const markdown = markdownOf(await open());
    expect(markdown).not.toContain("![Charge");
    expect(markdown).not.toContain("readings so far");
    expect(markdown.match(DATA_URI)).toHaveLength(1); // the panel only
    expect(markdown).not.toContain("Consumption"); // no charger trend: nothing to derive
  });

  it("shows the daily consumption from the logs: the measured days recover the true 24 Ah, today is partial, the blind spot is stated", async () => {
    const now = Date.now();
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    // 1 A house load all day, the charger gives 2 A from 06:30 to 17:30 (the
    // pack never fills): the truth is 24 Ah consumed per day. Seeded as the
    // log files a week of opens would have left, up to a day ago.
    const van = simulateVan({
      from: midnight.getTime() - 8 * 86_400_000,
      to: midnight.getTime(),
      loadA: 1,
      sunA: 2,
      startSoc: 90,
      capacityAh: 194.86, // the capacity the live BMS fixture reports and the estimator then uses
    });
    const logPath = join(environment.supportPath, "van-log.jsonl");
    for (let d = 8; d >= 1; d--) {
      for (const hour of [7, 22]) {
        const t = midnight.getTime() - d * 86_400_000 + hour * 3_600_000;
        if (t > midnight.getTime()) continue;
        appendCaptureLog({
          path: logPath,
          now,
          entry: {
            t,
            ective: {
              soc: Math.round(van.truthAt(t)),
              currentA: 0,
              voltageV: 13.3,
              capacityAh: 194.86,
              tempC: 20,
            },
            victron: null,
            estimateAtT: null,
          },
        });
      }
    }
    appendTrendsLog({
      path: join(environment.supportPath, "van-trends.jsonl"),
      line: trendsLogLine(van.trends, now)!,
      now,
    });

    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    const markdown = markdownOf(await open());
    expect(markdown).toMatch(
      /### Consumption · last 14 days · \d+ Ah\/day avg · \d+ Ah\/day charged in/,
    );
    expect(markdown).toContain("Charging the Victron does not see");
    const chart = imageSvg(markdown, "Consumption");
    expect(chart).toContain(">Today<");
    expect(chart).toContain(">so far<");
    expect(chart).toMatch(/>2[345] Ah</); // the seeded days
    expect(chart).toContain("avg ");
    assertClean(markdown, "van consumption");
  });

  it("history without trends still draws the bars; trends without history still draw the chart", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    historyMock.mockResolvedValue({
      ...fixtureVictronAll(Date.now()),
      trends: null,
    });
    let markdown = markdownOf(await open());
    expect(markdown).toContain("![Yield");
    expect(markdown).not.toContain("![Charge"); // 1 own reading, no solar

    clearVanState();
    historyMock.mockResolvedValue({
      ...fixtureVictronAll(Date.now()),
      history: { total: null, days: [], errors: [] },
    });
    markdown = markdownOf(await open());
    expect(markdown).not.toContain("![Yield");
    expect(imageSvg(markdown, "Charge")).toContain(">Solar<");
  });

  it("says in one quiet line that it samples in the background, and pauses / resumes that from an action", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    const renderer = await open();
    expect(markdownOf(renderer)).toContain(
      "_Background sampling every 15 min_",
    );
    const action = (title: string) =>
      renderer.root.findAllByType(Action).find((a) => a.props.title === title);

    await act(async () => {
      await action("Pause Background Sampling")!.props.onAction();
    });
    await waitFor(() =>
      markdownOf(renderer).includes("_Background sampling paused_"),
    );
    expect(action("Resume Background Sampling")).toBeDefined();
    expect(existsSync(vanStatePath(PAUSED_FILE))).toBe(true);

    await act(async () => {
      await action("Resume Background Sampling")!.props.onAction();
    });
    await waitFor(() =>
      markdownOf(renderer).includes("_Background sampling every 15 min_"),
    );
    expect(action("Pause Background Sampling")).toBeDefined();
    expect(existsSync(vanStatePath(PAUSED_FILE))).toBe(false);
    assertClean(markdownOf(renderer), "van sampler status");
  });

  it("keeps the battery and says the Victron key is missing", async () => {
    readMock.mockResolvedValue({ helper: HELPER_NO_KEY, keyMissing: true });
    const markdown = markdownOf(await open());
    expect(markdown).toContain("Victron key missing — run `make secrets`");
    expect(imageSvg(markdown, "Status")).toContain("−12.8 A");
    expect(imageSvg(markdown, "Status")).not.toContain(">SOLAR<");
    assertClean(markdown, "van without key");
  });

  it("shows the solar side when the BMS is busy with the phone app", async () => {
    readMock.mockResolvedValue({
      helper: { ...HELPER_BATTERY_BUSY, victron: HELPER_FULL.victron },
      keyMissing: false,
    });
    const markdown = markdownOf(await open());
    expect(markdown).toContain("phone app");
    expect(imageSvg(markdown, "Status")).toContain(">19<");
    expect(imageSvg(markdown, "Status")).not.toContain(">BATTERY<");
    assertClean(markdown, "van bms busy");
  });

  it("shows an error, not a blank pane, when nothing could be read", async () => {
    readMock.mockResolvedValue({
      helper: HELPER_BLUETOOTH_OFF,
      keyMissing: false,
    });
    const markdown = markdownOf(await open());
    expect(markdown).toContain("Bluetooth is off.");
    assertClean(markdown, "van bluetooth off");
  });

  it("keeps the last reading under an offline banner when a refresh fails", async () => {
    readMock.mockResolvedValueOnce({ helper: HELPER_FULL, keyMissing: false });
    const renderer = await open();

    readMock.mockResolvedValue({
      helper: HELPER_BLUETOOTH_OFF,
      keyMissing: false,
    });
    const refresh = renderer.root
      .findAllByType(Action)
      .find((a) => a.props.title === "Refresh")!;
    await act(async () => {
      refresh.props.onAction();
    });
    await waitFor(
      () => renderer.root.findByType(Detail).props.isLoading === false,
    );

    const markdown = markdownOf(renderer);
    expect(markdown).toContain("Van not reachable");
    expect(imageSvg(markdown, "Status")).toContain("−12.8 A"); // cached reading
    assertClean(markdown, "van offline banner");
  });

  it("keeps the old charts and says in one line why and how old they are", async () => {
    readMock.mockResolvedValue({ helper: HELPER_FULL, keyMissing: false });
    await open(); // fills the cache

    const later = Date.now() + 3 * 86_400_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    try {
      historyMock.mockRejectedValue(new Error("van-ble exited 1"));
      const renderer = await renderCommand(<VanPower />);
      await waitFor(() => historyMock.mock.calls.length === 2);
      // `Date.now` stands still here, so `waitFor` cannot time out: the
      // test timeout is what ends a line that never appears.
      await waitFor(() =>
        markdownOf(renderer).includes("Victron history unavailable"),
      );
      expect(markdownOf(renderer)).toContain("![Yield");
      expect(markdownOf(renderer)).toContain(
        "_Victron history unavailable (van-ble exited 1) · Victron data updated 3 d ago_",
      );
    } finally {
      clock.mockRestore();
    }
  });
});
