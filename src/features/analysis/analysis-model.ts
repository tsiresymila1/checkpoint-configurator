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

const TABLES = new Set(["csv", "tsv", "xlsx", "xlsm", "xls"]);
const DOCUMENTS = new Set(["pdf"]);

/** Spreadsheets and CSV files: they become tables to query. */
export const isTable = (file: Pick<SourceFile, "ext">) =>
  TABLES.has(file.ext.toLowerCase());

/** PDFs: their text is read as context (no OCR). */
export const isDocument = (file: Pick<SourceFile, "ext">) =>
  DOCUMENTS.has(file.ext.toLowerCase());

export const isAnalyzable = (file: Pick<SourceFile, "ext">) =>
  isTable(file) || isDocument(file);

const PATTERNS: [Tag, RegExp][] = [
  ["inventory", /inventory|\bsku|pallet|tote|\bbox|\bbag|product|stock/i],
  ["orders", /order|inbound|receiv|purchase/i],
  ["dispatch", /dispatch|outbound|shipment|shipping/i],
  ["holds", /\bholds?\b/i],
];

/** Tags a file belongs to, from its folder path and name (the structure is free-form). */
export function tagsOf(file: Pick<SourceFile, "name" | "folder">): Tag[] {
  const text = `${file.folder}/${file.name}`;
  return PATTERNS.filter(([, pattern]) => pattern.test(text)).map(
    ([tag]) => tag,
  );
}

export function availability(
  template: PromptTemplate,
  files: SourceFile[],
): { ok: boolean; missing: Tag[] } {
  const present = new Set(files.filter(isTable).flatMap(tagsOf));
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
  for (let v = 0; v <= top + step / 2; v += step)
    ticks.push(Math.round(v * 1e9) / 1e9);
  return { max: top, ticks };
}

export type Series = { name: string; values: number[] };

/** A chart as the screen draws it. */
export type Chart =
  | { kind: "bars" | "stacked"; categories: string[]; series: Series[] }
  | { kind: "lines"; categories: string[]; series: Series[] }
  | { kind: "donut"; categories: string[]; series: [Series] };

export type ReportBlock =
  | { type: "kpi"; label: string; value: string; note: string }
  | {
      type: "chart";
      title: string;
      insight: string;
      unit: string;
      chart: Chart;
    }
  | {
      type: "table";
      title: string;
      head: string[];
      rows: string[][];
      total_rows: number;
    }
  | { type: "text"; heading: string; body: string }
  | { type: "unavailable"; what: string; why: string };

export type ReportQuery = {
  id: string;
  purpose: string;
  sql: string;
  columns: string[];
  row_count: number;
  truncated: boolean;
  ms: number;
};

export type Report = {
  title: string;
  language: "en" | "fr";
  summary: string;
  blocks: ReportBlock[];
  assumptions: string[];
  questions: {
    topic: string;
    question: string;
    assumed: string;
    options: string[];
  }[];
  queries: ReportQuery[];
};

export type AnalysisResult = {
  /** True for the built-in demo report: its numbers are not from any file. */
  sample: boolean;
  report: Report;
  files: string[];
  model?: string;
  usage?: { queries: number; requests?: number; cost_usd?: number | null };
  /** Kept on the server: the run's id, its request, the files it read and when it was finished. */
  id?: string;
  prompt?: string;
  fileIds?: string[];
  createdAt?: number;
  /** True when the answer came from an earlier identical run instead of a new one. */
  cached?: boolean;
};

type ServerChart = {
  type: "chart";
  kind: "bar" | "stacked_bar" | "line" | "donut";
  title: string;
  insight: string;
  unit: string;
  categories: string[];
  series: Series[];
};

/** The server's rendered report, with its chart kinds mapped to what the screen draws. */
export function toReport(
  data: Omit<Report, "blocks"> & { blocks: unknown[] },
): Report {
  const blocks = (data.blocks as (ServerChart | ReportBlock)[]).map(
    (block): ReportBlock => {
      if (block.type !== "chart" || !("kind" in block))
        return block as ReportBlock;
      const { kind, categories, series } = block;
      const chart: Chart =
        kind === "donut"
          ? { kind, categories, series: [series[0]] }
          : kind === "line"
            ? { kind: "lines", categories, series }
            : { kind: kind === "bar" ? "bars" : "stacked", categories, series };
      return {
        type: "chart",
        title: block.title,
        insight: block.insight,
        unit: block.unit,
        chart,
      };
    },
  );
  return { ...data, blocks };
}

/** Table form of a chart, used by the table view and the CSV export. */
export function chartTable(chart: Chart): { head: string[]; body: string[][] } {
  const text = (n: number) => String(Math.round(n * 100) / 100);
  return {
    head: ["Category", ...chart.series.map((s) => s.name)],
    body: chart.categories.map((c, i) => [
      c,
      ...chart.series.map((s) => text(s.values[i])),
    ]),
  };
}

export function toCsv(table: { head: string[]; body: string[][] }) {
  const cell = (v: string) => {
    // Neutralize spreadsheet formulas in exported text.
    const safe =
      /^[=+\-@\t\r]/.test(v) && Number.isNaN(Number(v)) ? "'" + v : v;
    return /[",\n;]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  };
  return [table.head, ...table.body]
    .map((row) => row.map(cell).join(","))
    .join("\n");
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
  /** A PDF: how many pages and how much text it has (a scan has none). */
  document?: { pages: number; chars: number; has_text: boolean };
};

/** "12,480 rows · 8 columns" (and the sheet count when a workbook has several). */
export function describeProfile(profile: FileProfile): string {
  if (profile.document) {
    const { pages, chars, has_text } = profile.document;
    return has_text
      ? `${pages.toLocaleString("en-US")} page${pages === 1 ? "" : "s"} · ${chars.toLocaleString("en-US")} characters`
      : "No text: a scan";
  }
  const rows = profile.tables.reduce((n, t) => n + t.rows, 0),
    columns = Math.max(0, ...profile.tables.map((t) => t.columns.length)),
    count = (n: number, word: string) =>
      `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
  const parts = [count(rows, "row"), count(columns, "column")];
  if (profile.tables.length > 1)
    parts.push(count(profile.tables.length, "sheet"));
  return parts.join(" · ");
}
