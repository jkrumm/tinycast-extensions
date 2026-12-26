import { describe, it, expect } from "vitest";
import {
  RAYCAST_COLOR as C,
  areaChart,
  barChart,
  lineChart,
  menuBarRing,
  statCards,
  tile,
  toDataUri,
} from "../svg";
import { dailySpend, vanFixture } from "./fixtures";

// Each hero is rendered 1000× and timed. The target is < ~2 ms per render
// (a command draws a handful per open); the assertion is a loose 10 ms so a
// loaded machine can't flake it. A wall-clock bound, so not part of the unit
// gate: run `CHART_BENCH=1 bunx vitest run src/lib/chart/bench.test.ts` to see
// the table.
const RUNS = 1000;
const NOW = Date.UTC(2026, 9, 5, 14, 30);
const van = vanFixture({ end: NOW, hours: 72, count: 170 });
const days = dailySpend({ days: 7 }).map((value, i) => ({
  label: `d${i}`,
  value,
}));

const cases: Array<[string, () => string]> = [
  [
    "areaChart 72h × 170 pts",
    () =>
      areaChart({
        times: van.times,
        series: [
          {
            label: "Solar",
            color: C.yellow,
            values: van.solarW,
            extrema: true,
          },
        ],
      }),
  ],
  [
    "lineChart 72h",
    () =>
      lineChart({
        times: van.times,
        series: [{ color: C.green, values: van.soc, domain: [0, 100] }],
      }),
  ],
  [
    "barChart vertical × 7",
    () =>
      barChart({
        items: days,
        highlight: "last",
        threshold: { value: 4, label: "avg" },
      }),
  ],
  [
    "barChart horizontal × 6",
    () => barChart({ orientation: "horizontal", items: days.slice(0, 6) }),
  ],
  ["menuBarRing", () => menuBarRing({ percent: 62 })],
  [
    "tile + trend",
    () => tile({ glyph: "V", name: "Van", status: "82%", trend: van.soc }),
  ],
  [
    "statCards × 8",
    () =>
      statCards({
        size: "compact",
        cards: Array.from({ length: 8 }, (_, i) => ({
          label: `Card ${i}`,
          value: i * 12.5,
          unit: "W",
          tone: "good" as const,
        })),
      }),
  ],
  [
    "areaChart + toDataUri",
    () =>
      toDataUri(
        areaChart({
          times: van.times,
          series: [{ color: C.yellow, values: van.solarW }],
        }),
      ),
  ],
];

describe.skipIf(process.env.CHART_BENCH !== "1")("render cost", () => {
  it("every primitive renders in well under 10 ms (target < 2 ms)", () => {
    const rows: string[] = [];
    for (const [name, render] of cases) {
      for (let i = 0; i < 50; i++) render(); // warm up the JIT
      const start = performance.now();
      let bytes = 0;
      for (let i = 0; i < RUNS; i++) bytes = render().length;
      const ms = (performance.now() - start) / RUNS;
      rows.push(
        `${name.padEnd(28)} ${ms.toFixed(3).padStart(7)} ms  ${String(bytes).padStart(6)} B`,
      );
      expect(ms, name).toBeLessThan(10);
    }
    console.log(`\nms/render (${RUNS} runs)\n${rows.join("\n")}`);
  }, 30_000); // the body renders every case 1050 times; vitest's 5 s default cuts it off under load
});
