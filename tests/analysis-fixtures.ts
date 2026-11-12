// Test fixtures: a sample report, files and profile in the shapes the analysis screen consumes.
import type { AnalysisResult, FileProfile, SourceFile } from "../src/features/analysis/analysis-model.ts";

// Sample files, profile and report that let the screen be reviewed without real data.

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
    files: sampleFiles.filter((f) => f.ext !== "pdf").map((f) => f.name),
    report: {
      title: "Pallet and tote positions by area",
      language: "en",
      summary:
        "The site needs 2,070 pallet and 1,770 tote positions. Totes dominate the pick zone, while reserve is driven by pallets.",
      blocks: [
        {
          type: "kpi",
          label: "Pallet positions needed",
          value: "2,070",
          note: "",
        },
        {
          type: "kpi",
          label: "Tote positions needed",
          value: "1,770",
          note: "",
        },
        {
          type: "chart",
          title: "Positions needed by area",
          insight: "Totes dominate the pick zone; reserve is pallet-driven.",
          unit: "Positions",
          chart: {
            kind: "bars",
            categories: ["Receiving", "Reserve", "Pick zone", "Returns"],
            series: [
              { name: "Pallets", values: [420, 1180, 380, 90] },
              { name: "Totes", values: [180, 240, 1040, 310] },
            ],
          },
        },
        {
          type: "chart",
          title: "Weekly inbound volume",
          insight: "Nearly doubled in 12 weeks: 310 to 590 pallets.",
          unit: "Pallets",
          chart: {
            kind: "lines",
            categories: Array.from({ length: 12 }, (_, i) => `W${i + 1}`),
            series: [
              {
                name: "Pallets",
                values: [
                  310, 340, 325, 380, 410, 395, 450, 520, 480, 505, 560, 590,
                ],
              },
            ],
          },
        },
        {
          type: "chart",
          title: "Share of positions by area",
          insight: "Reserve and the pick zone hold most of the positions.",
          unit: "Positions",
          chart: {
            kind: "donut",
            categories: ["Receiving", "Reserve", "Pick zone", "Returns"],
            series: [{ name: "Positions", values: [600, 1420, 1420, 400] }],
          },
        },
      ],
      assumptions: ["Sample data: nothing here comes from your files."],
      questions: [],
      queries: [],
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
