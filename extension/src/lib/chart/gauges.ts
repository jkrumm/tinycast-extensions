// Glyphs: the menu-bar dot, the hub
// `tile` and the `heroRows` composition.
// Same theme as the charts so every hero reads as one family.

import {
  HERO_COL_WIDTH,
  RaycastColor,
  Size,
  THEME,
  fadeGradient,
  n,
  svgDocument,
  text,
} from "./core";
import { SparklineSpec, sparklineMarkup } from "./series";

// A bare status dot for the same 18×18pt glyph: filled, or an empty ring.
export function menuBarDot(spec: {
  filled: boolean;
  color?: RaycastColor; // defaults to the primary text colour
}): string {
  const size = 64;
  const color = spec.color ?? THEME.color.text;
  const paint = spec.filled
    ? `r="22" fill="${color}"`
    : `r="19" fill="none" stroke="${color}" stroke-width="6"`;
  return svgDocument(
    size,
    size,
    `<circle cx="${size / 2}" cy="${size / 2}" ${paint} />`,
  );
}

// ─── Hub tile (icon + name + one-line status, optional trend) ──────────────

export interface TileSpec {
  glyph: string; // one or two characters — fallback when no icon markup
  name: string;
  status: string; // one line, e.g. "3 overdue" or "…" while loading
  color?: RaycastColor;
  // Inner markup of a 512×512 command icon (assets/src/*.svg minus the outer
  // <svg>), drawn instead of the glyph so tiles match the launcher.
  iconMarkup?: string;
  trend?: SparklineSpec["values"]; // tiny sparkline under the status
}

// Wide 16:9 tile — icon left, name + live status right. Three columns of these
// fit the hub's commands in short rows.
export function tile(spec: TileSpec, opts?: Size): string {
  const width = opts?.width ?? 480;
  const height = opts?.height ?? 270;
  const color = spec.color ?? THEME.color.accent;
  const hasTrend = (spec.trend?.length ?? 0) > 1;
  const iconSize = height * 0.5;
  const iconX = height * 0.14;
  const iconY = hasTrend ? height * 0.2 : (height - iconSize) / 2;
  const textX = iconX + iconSize + height * 0.12;
  const gradient = fadeGradient({ color, from: 0.15, to: 0.04 });

  const icon = spec.iconMarkup
    ? `<g transform="translate(${n(iconX)} ${n(iconY)}) scale(${iconSize / 512})">${spec.iconMarkup}</g>`
    : `<rect x="${n(iconX)}" y="${n(iconY)}" width="${n(iconSize)}" height="${n(iconSize)}" rx="${n(iconSize * 0.22)}" fill="${color}" />${text(
        {
          x: iconX + iconSize / 2,
          y: iconY + iconSize * 0.66,
          content: spec.glyph,
          size: iconSize * 0.5,
          color: THEME.color.text,
          weight: 700,
        },
      )}`;

  const nameY = hasTrend ? height * 0.36 : height * 0.46;
  const statusY = hasTrend ? height * 0.54 : height * 0.66;
  const trend = hasTrend
    ? sparklineMarkup(
        { values: spec.trend ?? [], color },
        {
          x: textX - height * 0.02,
          y: height * 0.6,
          width: width - textX - height * 0.08,
          height: height * 0.28,
        },
      )
    : "";

  const body = `<defs>${gradient.def}</defs>
    <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${n(height * 0.1)}" fill="url(#${gradient.id})" stroke="${color}" stroke-opacity="0.28" stroke-width="1" />
    ${icon}
    ${text({ x: textX, y: nameY, content: spec.name, size: height * 0.14, color: THEME.color.text, weight: 600, anchor: "start" })}
    ${text({ x: textX, y: statusY, content: spec.status, size: height * 0.105, color: THEME.color.muted, anchor: "start" })}
    ${trend}`;

  return svgDocument(width, height, body);
}

// ─── Hero rows (existing hero SVGs stacked) ────────────────────────────────

interface SvgBody {
  width: number;
  height: number;
  body: string;
}

// Splits a `svgDocument()`-produced string back into its declared size and
// inner markup — lets `heroRows()` re-place an existing hero as one row
// of a taller composite instead of duplicating its drawing code.
function splitSvgDocument(svg: string): SvgBody {
  const match = svg.match(
    /<svg[^>]*\swidth="(\d+(?:\.\d+)?)"[^>]*\sheight="(\d+(?:\.\d+)?)"[^>]*>([\s\S]*)<\/svg>$/,
  );
  if (!match) throw new Error("heroRows: not a svgDocument() output");
  return { width: Number(match[1]), height: Number(match[2]), body: match[3] };
}

// Stacks pre-rendered heroes vertically in one image, centred, `gap` apart —
// two charts that share an x axis (and day/night bands) without the markdown
// paragraph gap between them. Gradient ids are deterministic per definition, so
// ids two rows share are identical.
export function heroRows(
  rows: string[],
  opts?: Size & { gap?: number },
): string {
  const width = opts?.width ?? HERO_COL_WIDTH;
  const gap = opts?.gap ?? 0;
  const parts = rows.map(splitSvgDocument);
  let y = 0;
  const groups = parts
    .map((part) => {
      const x = (width - part.width) / 2;
      const group = `<g transform="translate(${n(x)} ${n(y)})">${part.body}</g>`;
      y += part.height + gap;
      return group;
    })
    .join("");
  return svgDocument(width, opts?.height ?? y - gap, groups);
}
