import { layerBoxes, palletPatterns, palletTotals, validatePallet, type PalletInput } from "./pallet-engine.ts";
import { TOOL_VERSIONS } from "./lib/version.ts";
import { palletTypeOf } from "./pallet-types.ts";

const MM_PER_INCH = 25.4;
const KG_PER_LB = 0.45359237;

/** What the report needs of one SKU: its name, its code and the saved settings of the SKU Wizard. */
export type ReportEntry = {
  name: string;
  sku: string;
  settings: {
    p: PalletInput;
    packaging?: string;
    alignment?: string;
    quantityMode?: string;
    quantity?: number;
    overhang?: boolean;
    allowance?: number;
    selected?: number;
    fullLoad?: boolean;
    palletType?: string;
  };
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const num = (n: number, digits = 1) => (Number.isFinite(n) ? n.toLocaleString("en", { maximumFractionDigits: digits }) : "—");

/** The lines of one SKU: the figures grouped as a spec sheet. The weights follow the unit chosen (pounds by default). */
export function reportSections(entry: ReportEntry, metric: boolean) {
  const s = entry.settings;
  const p = s.p;
  if (validatePallet(p)) return null;
  const patterns = palletPatterns(p, {
    quantity: s.quantityMode === "manual" ? s.quantity : undefined,
    overhang: s.overhang ? (s.allowance ?? 0) : 0,
  });
  const pattern = patterns[s.fullLoad ? 0 : Math.min(s.selected ?? 0, patterns.length - 1)];
  if (!pattern) return null;
  const totals = palletTotals(p, pattern);
  const len = (mm: number) => `${num(mm / MM_PER_INCH, 2)} in`;
  const wt = (kg: number) => `${num(metric ? kg : kg / KG_PER_LB)} ${metric ? "kg" : "lb"}`;
  const packaging = s.packaging === "bag" ? "Bag" : s.packaging === "tote" ? "Tote" : "Box";
  const unit: [string, string][] = s.fullLoad
    ? [
        ["Type", "Full load (one block)"],
        ["Full load dimensions", `${len(p.length)} × ${len(p.width)} × ${len(p.height)}`],
        ["Full load weight", wt(p.weight)],
      ]
    : [
        ["Packaging", packaging],
        ["Unit dimensions", `${len(p.length)} × ${len(p.width)} × ${len(p.height)}`],
        ["Unit weight", wt(p.weight)],
      ];
  const pallet: [string, string][] = s.palletType === "none"
    ? [
        ["Pallet type", "No pallet"],
        ["Load area (W × D)", `${len(p.palletWidth)} × ${len(p.palletLength)}`],
      ]
    : [
    ["Pallet type", (() => { const t = palletTypeOf({ palletType: s.palletType, p }); return t ? `${t.name} (${t.label})` : "Custom"; })()],
    ["Pallet dimensions (W × D × H)", `${len(p.palletWidth)} × ${len(p.palletLength)} × ${len(p.palletHeight)}`],
    ["Empty pallet weight", wt(p.palletWeight)],
  ];
  const load: [string, string][] = [
    ["Load dimensions", `${len(totals.loadLength)} × ${len(totals.loadWidth)} × ${len(p.layers * p.height)}`],
    ["Total dimensions", `${len(Math.max(p.palletWidth, totals.loadWidth))} × ${len(Math.max(p.palletLength, totals.loadLength))} × ${len(totals.height)}`],
    ["Total height", len(totals.height)],
    ["Total weight (including pallet)", wt(totals.weight)],
    ...(s.fullLoad
      ? []
      : ([
          ["Units per layer", num(totals.perLayer)],
          ["Number of layers", num(p.layers)],
          ["Total number of packages", num(totals.units)],
        ] as [string, string][])),
    ["Surface usage", `${num(totals.coverage)}%`],
    ["Overhang per side", `L: ${len(totals.overhangLength)} · W: ${len(totals.overhangWidth)}`],
  ];
  const checks = {
    height: { ok: totals.heightOK, text: `Total height ${len(totals.height)} · limit ${len(p.maxHeight)}` },
    weight: { ok: totals.weightOK, text: `Gross weight ${wt(totals.weight)} · limit ${wt(p.maxWeight)}` },
  };
  const boxes = layerBoxes(pattern, p, 0, s.alignment ?? "parallel");
  return { unit, pallet, load, checks, boxes, totals, packaging, alignment: s.alignment ?? "parallel" };
}

const table = (title: string, rows: [string, string][]) =>
  `<section class="block"><h3>${esc(title)}</h3><table>${rows.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join("")}</table></section>`;

function entryHtml(entry: ReportEntry, metric: boolean, index: number, project: string) {
  const sections = reportSections(entry, metric);
  if (!sections)
    return `<article class="sku${index ? " next" : ""}"><h2>${esc(entry.name)} <small>${esc(entry.sku)}</small></h2><p class="warn">This product has no valid pallet configuration yet.</p></article>`;
  const { settings: s } = entry;
  const p = s.p;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-160 -160 ${p.palletLength + 320} ${p.palletWidth + 320}"><rect width="${p.palletLength}" height="${p.palletWidth}" fill="#b5966c"/>${sections.boxes
    .map(
      (b) =>
        `<rect x="${b.x + 2}" y="${b.y + 2}" width="${Math.max(1, b.length - 4)}" height="${Math.max(1, b.width - 4)}" rx="${s.packaging === "bag" ? Math.min(b.length, b.width) * 0.15 : 0}" fill="${s.packaging === "tote" ? "#597f87" : "#d7bd8e"}" stroke="#99764a" stroke-width="2"/>`,
    )
    .join("")}</svg>`;
  const badge = (c: { ok: boolean; text: string }) => `<li class="${c.ok ? "ok" : "bad"}"><b>${c.ok ? "Passed" : "Exceeded"}</b> ${esc(c.text)}</li>`;
  return `<article class="sku${index ? " next" : ""}">
    <h2>${esc(entry.name)} <small>${esc(entry.sku)}</small></h2>
    <p class="sub">${esc(project)}</p>
    <div class="figures">
      <div><b>${num(sections.totals.units)}</b><span>${s.fullLoad ? "full load" : "units per pallet"}</span></div>
      <div><b>${num(sections.totals.height / MM_PER_INCH, 1)} in</b><span>total height</span></div>
      <div><b>${num(metric ? sections.totals.weight : sections.totals.weight / KG_PER_LB, 0)} ${metric ? "kg" : "lb"}</b><span>loaded weight</span></div>
    </div>
    <div class="cols"><div class="plan">${svg}<p class="cap">Layer plan · ${esc(sections.alignment)} alignment</p></div>
    <div>${table("Unit", sections.unit)}${table("Pallet", sections.pallet)}</div></div>
    ${table("Load", sections.load)}
    <ul class="checks">${badge(sections.checks.height)}${badge(sections.checks.weight)}</ul>
    <p class="cap">${esc(LIMITS_NOTE)}</p>
  </article>`;
}

export const reportTitle = (count: number) => (count > 1 ? "Pallet load specifications — all SKUs" : "Pallet load specifications");
export const LIMITS_NOTE = "The limits are the ones entered for this SKU in the SKU Wizard (Pallet spec › Load limits & pallet weight), not a rating of the pallet.";
export const DISCLAIMER = [
  "These figures come from a geometric calculation of the unit, the pallet and the stacking pattern entered in the SKU Wizard. They are given for planning and information only.",
  "Stability, crushing of the packaging, strapping or wrapping, and handling conditions are not simulated and require validation by a qualified engineer before any purchase, design or installation. Checkpoint Group is not responsible for decisions taken on these figures alone.",
];

/** The printable report of one SKU or of every SKU of a project: the Checkpoint Group logo, the spec sheet of each SKU,
 *  and a disclaimer. `origin` makes the logo reachable from the frame the report is shown in. */
export function buildReport({ entries, project, metric, origin }: { entries: ReportEntry[]; project: string; metric: boolean; origin: string }): string {
  const date = new Date().toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" });
  const title = reportTitle(entries.length);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Checkpoint Group — ${esc(title)}</title><style>
    @page{size:letter;margin:16mm 14mm}
    *{box-sizing:border-box}
    body{margin:0;font:13px/1.5 Roboto,Arial,sans-serif;color:#1b3340;background:#fff}
    header.top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 28px;background:#003144;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    header.top img{height:34px}
    header.top div{text-align:right;font-size:12px;line-height:1.5;color:#c8d8de}
    header.top strong{display:block;font-size:15px;color:#fff}
    main{padding:22px 28px}
    h1{margin:0 0 4px;font-size:22px;color:#003144}
    .lead{margin:0 0 18px;color:#586a74}
    article.sku{margin:0 0 28px}
    article.next{break-before:page;page-break-before:always;padding-top:6px}
    h2{margin:0;font-size:17px;color:#003144}
    h2 small{margin-left:8px;font-size:12px;font-weight:400;color:#586a74}
    .sub{margin:2px 0 12px;color:#586a74;font-size:12px}
    .figures{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:0 0 16px}
    .figures div{padding:10px 12px;border:1px solid #d5dde1;border-top:3px solid #2aa59b;border-radius:4px;background:#f5f8f9}
    .figures b{display:block;font-size:19px;color:#003144}
    .figures span{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#586a74}
    .cols{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:0 0 6px}
    .plan svg{width:100%;height:200px;border:1px solid #d5dde1;border-radius:4px;background:#f5f8f9}
    .cap{margin:4px 0 0;font-size:11px;color:#586a74}
    section.block{margin:0 0 12px;break-inside:avoid}
    h3{margin:0 0 4px;padding-bottom:3px;border-bottom:2px solid #003144;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#003144}
    table{width:100%;border-collapse:collapse}
    th,td{padding:5px 0;border-bottom:1px solid #e3e9ec;text-align:left;vertical-align:top}
    th{width:48%;font-weight:400;color:#586a74}
    td{font-weight:600}
    .checks{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0;padding:0;list-style:none}
    .checks li{padding:5px 10px;border-radius:4px;font-size:12px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .checks .ok{background:#e3f4ef;color:#0d5b50}
    .checks .bad{background:#fbe6e3;color:#8c2a1d}
    .warn{color:#8c2a1d}
    .disclaimer{margin:26px 0 0;padding:14px 16px;border:1px solid #d5dde1;border-left:4px solid #003144;border-radius:4px;background:#f5f8f9;break-inside:avoid;font-size:11.5px;color:#41545e}
    .disclaimer h3{border:0;margin:0 0 4px}
    .disclaimer p{margin:0 0 6px}
    footer{padding:12px 28px 22px;font-size:11px;color:#7a8a93}
    @media print{main{padding:0}header.top{padding:14px 18px}}
  </style></head><body>
  <header class="top"><img src="${origin}/brand/checkpoint-group-white.svg" alt="Checkpoint Group"><div><strong>${esc(title)}</strong>${esc(project)}<br>${date}</div></header>
  <main>
    <h1>${esc(title)}</h1>
    <p class="lead">${entries.length > 1 ? `${entries.length} SKUs of the project “${esc(project)}”.` : `SKU Wizard result for “${esc(project)}”.`}</p>
    ${entries.map((e, i) => entryHtml(e, metric, i, project)).join("")}
    <section class="disclaimer"><h3>Disclaimer</h3>
      ${DISCLAIMER.map((p) => `<p>${esc(p)}</p>`).join("")}
    </section>
  </main>
  <footer>Checkpoint Group · SKU Wizard v${esc(TOOL_VERSIONS["SKU Wizard"])}</footer>
  </body></html>`;
}
