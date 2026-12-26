// Public entry of the SVG chart library for Tinycast hero/tile images. The
// implementation lives in `lib/chart/` (core: theme + plumbing, series: area /
// line charts, bars: bar charts, cards: panel and stat cards, gauges: menu-bar
// ring and dot, tile, hero rows); import from here. Reference: `.claude/skills/svg-charts/SKILL.md`.

export {
  HERO_COL_WIDTH,
  RAYCAST_COLOR,
  THEME,
  assertLegible,
  clamp,
  computeImageScale,
  escapeXml,
  formatNumber,
  svgDocument,
  thresholdColor,
  toDataUri,
} from "./chart/core";
export type { RaycastColor, Size } from "./chart/core";

export { areaChart, lineChart } from "./chart/series";
export type {
  ChartMark,
  ReferenceLine,
  SparklineSpec,
  TimeChartSpec,
  TimeSeries,
} from "./chart/series";

export { barChart } from "./chart/bars";
export type { BarChartSpec, BarItem } from "./chart/bars";

export { statCards, statusPanel } from "./chart/cards";
export type {
  PanelColumn,
  StatCard,
  StatCardsSpec,
  StatusPanelSpec,
  StatDelta,
  StatTone,
} from "./chart/cards";

export { heroRows, menuBarDot, menuBarRing, tile } from "./chart/gauges";
export type { MenuBarRingSpec, TileSpec } from "./chart/gauges";
