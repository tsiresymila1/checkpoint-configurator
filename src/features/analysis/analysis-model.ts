// Pure helpers for the Data Analysis tool (no React, no DOM): prompts, file detection, chart data.

export type SourceFile = {
  id: string;
  name: string;
  /** Folder path inside Client Data, "" for the root. */
  folder: string;
  ext: string;
};

export type Tag = "inventory" | "orders" | "dispatch" | "holds";

export type PromptTemplate = {
  id: string;
  group: "Sizing" | "Inventory" | "Orders" | "Dispatch" | "Holds";
  label: string;
  text: string;
  /** Every tag must be present among the selected files. */
  needs: Tag[];
};

export const promptLibrary: PromptTemplate[] = [
  {
    id: "pallets-vs-totes",
    group: "Sizing",
    label: "Pallets vs totes per area",
    text: "Compare the number of pallets and totes needed per area.",
    needs: ["inventory"],
  },
  {
    id: "peak-positions",
    group: "Sizing",
    label: "Positions needed at peak",
    text: "How many storage positions are needed at the peak week of inbound volume?",
    needs: ["inventory", "orders"],
  },
  {
    id: "abc",
    group: "Inventory",
    label: "ABC analysis of SKUs",
    text: "Run an ABC analysis of the SKUs by volume.",
    needs: ["inventory"],
  },
  {
    id: "dimensions",
    group: "Inventory",
    label: "Dimensions and weight",
    text: "Show the distribution of SKU dimensions and weights.",
    needs: ["inventory"],
  },
  {
    id: "weekly-inbound",
    group: "Orders",
    label: "Weekly inbound volume",
    text: "Show the weekly inbound volume trend.",
    needs: ["orders"],
  },
  {
    id: "peak-hours",
    group: "Orders",
    label: "Peak hours",
    text: "Show order volume by weekday and hour to find the peak hours.",
    needs: ["orders"],
  },
  {
    id: "dispatch-daily",
    group: "Dispatch",
    label: "Daily outbound volume",
    text: "Show the daily outbound volume and its peaks.",
    needs: ["dispatch"],
  },
  {
    id: "holds-reason",
    group: "Holds",
    label: "Holds by reason",
    text: "Break down the holds by reason.",
    needs: ["holds"],
  },
];

const ANALYZABLE = new Set(["csv", "tsv", "xlsx", "xlsm", "xls"]);

export const isAnalyzable = (file: Pick<SourceFile, "ext">) =>
  ANALYZABLE.has(file.ext.toLowerCase());

const PATTERNS: [Tag, RegExp][] = [
  ["inventory", /inventory|\bsku|pallet|tote|\bbox|\bbag|product|stock/i],
  ["orders", /order|inbound|receiv|purchase/i],
  ["dispatch", /dispatch|outbound|shipment|shipping/i],
  ["holds", /\bholds?\b/i],
];

/** Tags a file belongs to, from its folder path and name (the structure is free-form). */
export function tagsOf(file: Pick<SourceFile, "name" | "folder">): Tag[] {
  const text = `${file.folder}/${file.name}`;
  return PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([tag]) => tag);
}

export function availability(
  template: PromptTemplate,
  files: SourceFile[],
): { ok: boolean; missing: Tag[] } {
  const present = new Set(files.filter(isAnalyzable).flatMap(tagsOf));
  const missing = template.needs.filter((tag) => !present.has(tag));
  return { ok: !missing.length, missing };
}

/** A round axis maximum and its ticks (about `count` intervals). */
export function niceScale(max: number, count = 3) {
  if (!Number.isFinite(max) || max <= 0) return { max: 1, ticks: [0, 1] };
  const rough = max / count,
    magnitude = 10 ** Math.floor(Math.log10(rough)),
    step =
      [1, 2, 2.5, 3, 4, 5, 10]
        .map((m) => m * magnitude)
        .find((candidate) => candidate >= rough) ?? 10 * magnitude,
    top = Math.round(Math.ceil(max / step) * step * 1e9) / 1e9,
    ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1e9) / 1e9);
  return { max: top, ticks };
}

/** Bin a value into one of `levels` intensity steps (0 = lowest), relative to `max`. */
export function level(value: number, max: number, levels = 6) {
  if (max <= 0 || value <= 0) return 0;
  return Math.min(levels - 1, Math.floor((value / max) * levels));
}

export type Chart =
  | {
      kind: "bars";
      id: string;
      title: string;
      insight: string;
      categories: string[];
      series: { name: string; values: number[] }[];
    }
  | {
      kind: "line";
      id: string;
      title: string;
      insight: string;
      unit: string;
      labels: string[];
      values: number[];
    }
  | {
      kind: "heat";
      id: string;
      title: string;
      insight: string;
      unit: string;
      rows: string[];
      cols: string[];
      values: number[][];
    }
  | {
      kind: "curve";
      id: string;
      title: string;
      insight: string;
      /** [share of items %, cumulative share of volume %] */
      points: [number, number][];
      zones: { at: number; label: string }[];
      highlight: { x: number; y: number; label: string };
    };

export type AnalysisResult = {
  sample: boolean;
  steps: string[];
  kpis: { id: string; label: string; value: string; note: string }[];
  charts: Chart[];
  computation: {
    rows: number;
    method: string;
    mapping: { column: string; as: string; status: "matched" | "confirm" }[];
  };
};

/** Table form of a chart, used by the table view and the CSV export. */
export function chartTable(chart: Chart): { head: string[]; body: string[][] } {
  const text = (n: number) => String(Math.round(n * 100) / 100);
  switch (chart.kind) {
    case "bars":
      return {
        head: ["Category", ...chart.series.map((s) => s.name)],
        body: chart.categories.map((c, i) => [
          c,
          ...chart.series.map((s) => text(s.values[i])),
        ]),
      };
    case "line":
      return {
        head: ["Period", chart.unit],
        body: chart.labels.map((l, i) => [l, text(chart.values[i])]),
      };
    case "heat":
      return {
        head: ["", ...chart.cols],
        body: chart.rows.map((r, i) => [r, ...chart.values[i].map(text)]),
      };
    case "curve":
      return {
        head: ["Share of items (%)", "Cumulative volume (%)"],
        body: chart.points.map(([x, y]) => [text(x), text(y)]),
      };
  }
}

export function toCsv(table: { head: string[]; body: string[][] }) {
  const cell = (v: string) => {
    // Neutralize spreadsheet formulas in exported text.
    const safe = /^[=+\-@\t\r]/.test(v) && Number.isNaN(Number(v)) ? "'" + v : v;
    return /[",\n;]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  };
  return [table.head, ...table.body].map((row) => row.map(cell).join(",")).join("\n");
}

export type Cell = { c: number; r: number; n: number };

/**
 * Grid cells for the results board: desktop columns `c` (of 12), rows `r`, and columns on
 * narrow screens `n` (of 6). The cells always fill whole rows, so the board has no holes.
 * Items are returned in DOM order: first chart, KPIs, the other charts, then the method card.
 */
export function layoutFor(kpiCount: number, chartCount: number) {
  const kpis = Math.min(4, kpiCount);
  if (kpis === 2 && chartCount === 4)
    return {
      kpis: [{ c: 5, r: 1, n: 3 }, { c: 5, r: 1, n: 3 }] as Cell[],
      charts: [
        { c: 7, r: 2, n: 6 },
        { c: 5, r: 2, n: 3 },
        { c: 7, r: 2, n: 6 },
        { c: 7, r: 2, n: 3 },
      ] as Cell[],
      method: { c: 5, r: 2, n: 6 } as Cell,
    };
  const span = kpis ? 12 / (kpis === 3 ? 3 : kpis) : 0;
  return {
    // On narrow screens KPIs pair up; an odd one out takes the full width.
    kpis: Array.from({ length: kpis }, (_, i) => ({
      c: span,
      r: 1,
      n: kpis % 2 && i === kpis - 1 ? 6 : 3,
    })),
    charts: Array.from({ length: chartCount }, (_, i) => ({
      c: i === chartCount - 1 && chartCount % 2 ? 12 : 6,
      r: 2,
      n: 6,
    })),
    method: { c: 12, r: 2, n: 6 } as Cell,
  };
}

export type ColumnProfile = {
  name: string;
  type: "integer" | "number" | "date" | "boolean" | "text" | "mixed" | "empty";
  nulls: number;
  distinct?: number | null;
  unique?: boolean;
  min?: number | string;
  max?: number | string;
  mean?: number;
  samples?: string[];
};
export type TableProfile = {
  name: string;
  rows: number;
  truncated: boolean;
  notes: string[];
  columns: ColumnProfile[];
};
export type FileProfile = {
  file: string;
  size: number;
  sha256: string;
  tables: TableProfile[];
};

/** "12,480 rows · 8 columns" (and the sheet count when a workbook has several). */
export function describeProfile(profile: FileProfile): string {
  const rows = profile.tables.reduce((n, t) => n + t.rows, 0),
    columns = Math.max(0, ...profile.tables.map((t) => t.columns.length)),
    count = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
  const parts = [count(rows, "row"), count(columns, "column")];
  if (profile.tables.length > 1) parts.push(count(profile.tables.length, "sheet"));
  return parts.join(" · ");
}
