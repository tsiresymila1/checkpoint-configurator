import { jsPDF } from "jspdf";
import { DISCLAIMER, LIMITS_NOTE, reportSections, reportTitle, type ReportEntry } from "./pallet-report.ts";
import { TOOL_VERSIONS } from "./lib/version.ts";

/** The pallet load report as a PDF drawn by the app, so that its colours do not depend on the print settings of the
 *  browser. Letter, one sheet per SKU, the disclaimer at the end. */
type RGB = [number, number, number];
const NAVY: RGB = [0, 49, 68];
const INK: RGB = [27, 51, 64];
const MUTED: RGB = [88, 106, 116];
const LINE: RGB = [213, 221, 225];
const SOFT: RGB = [245, 248, 249];
const TEAL: RGB = [42, 165, 155];
const PALLET: RGB = [181, 150, 108];
const CARTON: RGB = [215, 189, 142];
const TOTE: RGB = [89, 127, 135];
const WHITE: RGB = [255, 255, 255];

const W = 612,
  H = 792,
  M = 40,
  MM_PER_INCH = 25.4,
  KG_PER_LB = 0.45359237;

const num = (n: number, digits = 1) => (Number.isFinite(n) ? n.toLocaleString("en", { maximumFractionDigits: digits }) : "-");

function text(d: jsPDF, value: string, x: number, y: number, size: number, color: RGB = INK, o: { bold?: boolean; align?: "left" | "right"; max?: number } = {}): void {
  d.setFont("helvetica", o.bold ? "bold" : "normal");
  d.setFontSize(size);
  if (o.max) {
    const w = d.getTextWidth(value);
    if (w > o.max) d.setFontSize((size * o.max) / w);
  }
  d.setTextColor(...color);
  d.text(value, x, y, { align: o.align ?? "left" });
}

function box(d: jsPDF, x: number, y: number, w: number, h: number, fill: RGB, stroke?: RGB): void {
  d.setFillColor(...fill);
  if (stroke) {
    d.setDrawColor(...stroke);
    d.setLineWidth(0.6);
  }
  d.rect(x, y, w, h, stroke ? "FD" : "F");
}

/** A titled table of label / value lines; returns where the next block starts. */
function table(d: jsPDF, title: string, rows: [string, string][], x: number, y: number, w: number): number {
  text(d, title.toUpperCase(), x, y, 9, NAVY, { bold: true });
  d.setDrawColor(...NAVY);
  d.setLineWidth(1.4);
  d.line(x, y + 4, x + w, y + 4);
  let at = y + 4;
  for (const [label, value] of rows) {
    at += 16;
    text(d, label, x, at - 4, 9, MUTED, { max: w * 0.46 });
    text(d, value, x + w * 0.48, at - 4, 9, INK, { bold: true, max: w * 0.52 });
    d.setDrawColor(...LINE);
    d.setLineWidth(0.5);
    d.line(x, at, x + w, at);
  }
  return at + 16;
}

/** The layer seen from above, as the SKU Wizard lays it on the pallet. */
function plan(d: jsPDF, entry: ReportEntry, boxes: { x: number; y: number; length: number; width: number }[], x: number, y: number, w: number, h: number): void {
  const p = entry.settings.p;
  box(d, x, y, w, h, SOFT, LINE);
  const minX = Math.min(0, ...boxes.map((b) => b.x)),
    minY = Math.min(0, ...boxes.map((b) => b.y)),
    maxX = Math.max(p.palletLength, ...boxes.map((b) => b.x + b.length)),
    maxY = Math.max(p.palletWidth, ...boxes.map((b) => b.y + b.width));
  const k = Math.min((w - 24) / (maxX - minX), (h - 24) / (maxY - minY));
  const ox = x + (w - (maxX - minX) * k) / 2 - minX * k,
    oy = y + (h - (maxY - minY) * k) / 2 - minY * k;
  box(d, ox, oy, p.palletLength * k, p.palletWidth * k, PALLET);
  for (const b of boxes) box(d, ox + b.x * k + 0.5, oy + b.y * k + 0.5, Math.max(1, b.length * k - 1), Math.max(1, b.width * k - 1), entry.settings.packaging === "tote" ? TOTE : CARTON, [153, 118, 74]);
}

function header(d: jsPDF, title: string, project: string, date: string, logo?: string): void {
  box(d, 0, 0, W, 66, NAVY);
  if (logo) d.addImage(logo, "PNG", M, 17, 135, (135 / 595.28) * 141.39, "logo", "FAST");
  else text(d, "CHECKPOINT GROUP", M, 38, 14, WHITE, { bold: true });
  text(d, title, W - M, 26, 12, WHITE, { bold: true, align: "right", max: 330 });
  text(d, project, W - M, 41, 9, [200, 216, 222], { align: "right", max: 330 });
  text(d, date, W - M, 54, 9, [200, 216, 222], { align: "right" });
}

function badge(d: jsPDF, check: { ok: boolean; text: string }, x: number, y: number): number {
  const word = check.ok ? "Passed" : "Exceeded";
  d.setFont("helvetica", "bold");
  d.setFontSize(8.5);
  const first = d.getTextWidth(word) + 4;
  d.setFont("helvetica", "normal");
  const w = first + d.getTextWidth(check.text) + 16;
  box(d, x, y, w, 18, check.ok ? [227, 244, 239] : [251, 230, 227]);
  const color: RGB = check.ok ? [13, 91, 80] : [140, 42, 29];
  text(d, word, x + 8, y + 12, 8.5, color, { bold: true });
  text(d, check.text, x + 8 + first, y + 12, 8.5, color);
  return w;
}

export function buildReportPdf({ entries, project, metric, logo }: { entries: ReportEntry[]; project: string; metric: boolean; logo?: string }): { doc: jsPDF; filename: string } {
  const date = new Date().toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" });
  const title = reportTitle(entries.length);
  const d = new jsPDF({ unit: "pt", format: "letter" });
  d.setProperties({ title: `Checkpoint Group - ${title}`, creator: "SKU Wizard" });
  let y = 0;
  const sheet = () => {
    header(d, title, project, date, logo);
    y = 96;
  };
  entries.forEach((entry, index) => {
    if (index) d.addPage();
    sheet();
    text(d, entry.name, M, y, 15, NAVY, { bold: true, max: W - 2 * M - 80 });
    text(d, entry.sku, W - M, y, 9, MUTED, { align: "right" });
    text(d, project, M, y + 15, 9, MUTED, { max: W - 2 * M });
    y += 28;
    const sections = reportSections(entry, metric);
    if (!sections) {
      text(d, "This product has no valid pallet configuration yet.", M, y + 14, 10, [140, 42, 29]);
      y += 30;
      return;
    }
    const third = (W - 2 * M - 16) / 3;
    const figures: [string, string][] = [
      [num(sections.totals.units), entry.settings.fullLoad ? "FULL LOAD" : "UNITS PER PALLET"],
      [`${num(sections.totals.height / MM_PER_INCH, 1)} in`, "TOTAL HEIGHT"],
      [`${num(metric ? sections.totals.weight : sections.totals.weight / KG_PER_LB, 0)} ${metric ? "kg" : "lb"}`, "LOADED WEIGHT"],
    ];
    figures.forEach(([value, label], i) => {
      const x = M + i * (third + 8);
      box(d, x, y, third, 44, SOFT, LINE);
      box(d, x, y, third, 2.5, TEAL);
      text(d, value, x + 10, y + 23, 14, NAVY, { bold: true, max: third - 20 });
      text(d, label, x + 10, y + 36, 7.5, MUTED);
    });
    y += 62;
    const half = (W - 2 * M - 16) / 2;
    plan(d, entry, sections.boxes, M, y, half, 150);
    text(d, `Layer plan · ${sections.alignment} alignment`, M, y + 163, 8, MUTED);
    const right = table(d, "Pallet", sections.pallet, M + half + 16, table(d, "Unit", sections.unit, M + half + 16, y + 8, half), half);
    y = Math.max(y + 182, right);
    y = table(d, "Load", sections.load, M, y, W - 2 * M);
    const w = badge(d, sections.checks.height, M, y - 6);
    const w2 = M + w + 8;
    const next = w2 + 220 > W - M;
    badge(d, sections.checks.weight, next ? M : w2, next ? y + 16 : y - 6);
    y += next ? 48 : 26;
    d.setFont("helvetica", "normal");
    d.setFontSize(8);
    const note: string[] = d.splitTextToSize(LIMITS_NOTE, W - 2 * M);
    note.forEach((line, i) => text(d, line, M, y + i * 11, 8, MUTED));
    y += note.length * 11 + 10;
  });
  d.setFont("helvetica", "normal");
  d.setFontSize(8.5);
  const paragraphs: string[][] = DISCLAIMER.map((p) => d.splitTextToSize(p, W - 2 * M - 28));
  const height = 30 + paragraphs.reduce((a, p) => a + p.length * 11 + 5, 0);
  if (y + height > H - 40) {
    d.addPage();
    sheet();
  }
  box(d, M, y, W - 2 * M, height, SOFT, LINE);
  box(d, M, y, 3, height, NAVY);
  text(d, "DISCLAIMER", M + 14, y + 17, 9, NAVY, { bold: true });
  let line = y + 33;
  for (const p of paragraphs) {
    p.forEach((l) => {
      text(d, l, M + 14, line, 8.5, [65, 84, 94]);
      line += 11;
    });
    line += 5;
  }
  const pages = d.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    d.setPage(i);
    text(d, `Checkpoint Group · SKU Wizard v${TOOL_VERSIONS["SKU Wizard"]}`, M, H - 20, 8, [122, 138, 147]);
    text(d, `${i} / ${pages}`, W - M, H - 20, 8, [122, 138, 147], { align: "right" });
  }
  const slug = project.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return { doc: d, filename: `pallet-load-${slug || "report"}.pdf` };
}
