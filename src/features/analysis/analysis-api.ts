import type { AnalysisResult, FileProfile, SourceFile } from "./analysis-model";

// The analysis engine (AI plan + server-side computation) is not built yet: these are the sample files,
// profile and report that let the screen be reviewed without real data.

export const sampleFiles: SourceFile[] = [
  {
    id: "s1",
    name: "pallets.csv",
    folder: "Inventory - SKU/Pallet",
    ext: "csv",
  },
  { id: "s2", name: "totes.xlsx", folder: "Inventory - SKU/Tote", ext: "xlsx" },
  { id: "s3", name: "orders_in.xlsx", folder: "Orders - Inbound", ext: "xlsx" },
  {
    id: "s4",
    name: "dispatch_out.csv",
    folder: "Dispatch - Outbound",
    ext: "csv",
  },
  { id: "s5", name: "rfq.pdf", folder: "RFQ", ext: "pdf" },
];
export const sampleEmptyFolders = ["Holds"];

export function sampleResult(): AnalysisResult {
  return {
    sample: true,
    title: "Pallet and tote positions by area",
    summary:
      "The site needs 2,070 pallet and 1,770 tote positions. Totes dominate the pick zone, while reserve is driven by pallets.",
    kpis: [
      {
        id: "pallets",
        label: "Pallet positions needed",
        value: "2,070",
        note: "4 areas",
      },
      {
        id: "totes",
        label: "Tote positions needed",
        value: "1,770",
        note: "4 areas",
      },
    ],
    charts: [
      {
        kind: "bars",
        id: "positions",
        title: "Positions needed by area",
        insight: "Totes dominate the pick zone; reserve is pallet-driven.",
        categories: ["Receiving", "Reserve", "Pick zone", "Returns"],
        series: [
          { name: "Pallets", values: [420, 1180, 380, 90] },
          { name: "Totes", values: [180, 240, 1040, 310] },
        ],
      },
      {
        kind: "line",
        id: "inbound",
        title: "Weekly inbound volume",
        insight: "Nearly doubled in 12 weeks: 310 to 590 pallets.",
        unit: "Pallets",
        labels: Array.from({ length: 12 }, (_, i) => `W${i + 1}`),
        values: [310, 340, 325, 380, 410, 395, 450, 520, 480, 505, 560, 590],
      },
      {
        kind: "heat",
        id: "peaks",
        title: "Orders by weekday and hour",
        insight: "Peaks Tuesday to Thursday, 08:00 to 12:00.",
        unit: "Orders",
        rows: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
        cols: ["06", "08", "10", "12", "14", "16", "18", "20"],
        values: [0.75, 1, 1, 0.95, 0.6, 0.1, 0.04].map((day, i) =>
          [0.1, 0.85, 1, 0.7, 0.5, 0.4, 0.2, 0.05].map((hour, j) =>
            Math.round(
              410 * day * hour * (0.92 + 0.08 * Math.sin(i * 3 + j * 2)),
            ),
          ),
        ),
      },
      {
        kind: "curve",
        id: "abc",
        title: "SKU concentration",
        insight: "20% of SKUs carry 80% of volume: class A.",
        points: [
          [0, 0],
          [2, 28],
          [5, 46],
          [10, 64],
          [20, 80],
          [30, 88],
          [50, 95],
          [75, 99],
          [100, 100],
        ],
        zones: [
          { at: 20, label: "A" },
          { at: 50, label: "B" },
          { at: 100, label: "C" },
        ],
        highlight: { x: 20, y: 80, label: "80% of volume" },
      },
    ],
    computation: {
      rows: 15690,
      method:
        "Positions = quantity divided by units per location, rounded up, per area, over all rows. The model picked the columns and the method; the server did the arithmetic.",
      mapping: [
        { column: "Area", as: "area", status: "matched" },
        { column: "Qty", as: "quantity", status: "matched" },
        { column: "Unit", as: "handling unit", status: "matched" },
        { column: "PalletQty", as: "units per pallet", status: "confirm" },
      ],
    },
  };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Plausible profile for the sample files, so the screen can be reviewed without real data. */
export async function sampleProfile(file: SourceFile): Promise<FileProfile> {
  await wait(350);
  const orders = /order|dispatch/i.test(file.folder + file.name),
    columns: FileProfile["tables"][number]["columns"] = orders
      ? [
          {
            name: "Order date",
            type: "date",
            nulls: 0,
            min: "2025-01-06",
            max: "2025-12-19",
          },
          { name: "SKU", type: "text", nulls: 0, distinct: 840 },
          {
            name: "Quantity",
            type: "integer",
            nulls: 12,
            min: 1,
            max: 960,
            mean: 41.2,
          },
          { name: "Customer", type: "text", nulls: 85, distinct: 213 },
        ]
      : [
          { name: "SKU", type: "text", nulls: 0, distinct: 3210, unique: true },
          { name: "Area", type: "text", nulls: 0, distinct: 4 },
          {
            name: "Qty",
            type: "integer",
            nulls: 0,
            min: 1,
            max: 1500,
            mean: 86.4,
          },
          { name: "Unit", type: "text", nulls: 3, distinct: 2 },
          {
            name: "PalletQty",
            type: "integer",
            nulls: 41,
            min: 1,
            max: 120,
            mean: 24.7,
          },
        ];
  return {
    file: file.name,
    size: 180000,
    sha256: "sample",
    tables: [
      {
        name: file.ext === "csv" ? file.name : "Items",
        rows: orders ? 9842 : 12480,
        truncated: false,
        notes: [],
        columns,
      },
    ],
  };
}
