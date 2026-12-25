# Charts, heroes and the Detail layout

Read this before changing a chart, a hero image, an icon or the layout of a Detail. API, theme and design rules: `.claude/skills/svg-charts/SKILL.md`.

## Hero images

A command's hero builders live in a pure `<feature>/heroes.ts` (no `@raycast/api`) and are listed in
`lib/chart/production-heroes.ts`, so tests and previews render exactly what ships. Embed the SVG through
`toDataUri()` into markdown, `Grid.Item.content` or a `MenuBarExtra` icon. Colours are always
`raycast-*` names (`RAYCAST_COLOR`), never hex, because Tinycast rewrites them to the live theme.

**Preview loop after any chart change**: `make previews` renders every hero and a
gallery to `/tmp/tinycast-previews/` (`*.{dark,light}.png`, `sheet-*.png`; `ARGS="van
--coresvg"` filters / renders through macOS' own SVG decoder) — read the PNGs back
before calling a chart done. Plain `rsvg-convert` can't render `raycast-*` tokens as-is;
the script substitutes Tinycast's resolved palette first.

**Sizing is `HERO_COL_WIDTH` (720), not a full-window guess.** Every Detail
command drops its `Detail.Metadata` sidebar once the hero images carry the
numbers a sidebar used to (see § Metadata below),
so the markdown pane is the full column (~730pt at the 750-wide `standard`
window) — `HERO_COL_WIDTH` is a conservative round number under that.
`toDataUri()` always appends a `?raycast-width=&raycast-height=` hint
matching the SVG's own declared size (Tinycast has no 220pt image height
cap — it draws at intrinsic/hinted size, never upscaling). `assertLegible` plus svg.test.ts's production-hero block
enforce ≥11pt text (≥20pt for the one headline number, `role: "primary"`) at that
column width for every production hero — run it after any layout change.

## Metadata: no sidebar, full-width heroes

`claude-usage`, `netgear`, `battery`, `speed-test`, and `van-power` render **no
`Detail.Metadata` sidebar**, and share one look: **no filled boxes** (Tinycast's
window is translucent — grey cards read like form fields), only hairlines and
type, built from the `raycast-*` tokens so both appearances work. Top down:
**status panel → quiet metrics row → charts → (only what is left) a markdown
table**, and **every number is drawn once**.

- `statusPanel()` (`lib/chart/cards.ts`) — 1–3 big headline columns (label, one
  number, a horizontal gauge, one sub line); it replaces rows of big rings that
  ate the fold for two numbers. Van Power (battery + solar), battery
  (charge + health), speed-test (download + upload), netgear (signal + battery).
  Claude usage (pool + per-account weekly with a week-elapsed tick; one account: weekly + 5h).
- `statCards({ size: "compact" })` — one hairline row of label-over-value
  metrics: battery's voltage/temperature/adapter, speed-test's
  latency/responsiveness/interface, netgear's internet (toned)/data/uptime/
  clients, claude-usage's each account's 5h/today (vs avg)/7-day spend (one account: weekly pace/week gone/today/quota-week spend). Van Power has
  none: cell spread and temperature are **warning lines** (spread ≥ 100 mV, or ≥ 50 mV while the charge is 20–90 % — cells naturally diverge at the ends of charge —
  < 5 °C or > 40 °C), cycles/capacity/charger current are cut as numbers that
  change no decision.
- A markdown table stays only for genuinely long-tail reference text, using
  Tinycast's real `Grid` table rendering (since 0.12.x): netgear's
  roaming/APN/PIN/SMS/SIM operator, speed-test's "Recent Tests", netgear's
  "Connected Devices" and watchdog log (plain `Detail`s with a table too, not
  `List`s).

Charts that repeat a panel number drop their last-value chip (`lastValues:
false`). `.claude/skills/svg-charts/SKILL.md` has the API and the
panel-vs-cards-vs-table rule.

## Command icons

Generated, never hand-edited: `extension/assets/src/*.svg` (512², rounded square, one colour, white
glyph; plain hex, because these are static PNG assets and Tinycast rewrites `raycast-*` names only
in inline `data:` SVGs) → `make icons` → `extension/assets/*.png`, wired per command through `icon` in
`package.json`. A menu-bar command reuses its parent command's icon.
