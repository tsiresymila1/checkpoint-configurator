import { jsPDF } from "jspdf";
import { buildingResult, layout, truckOf } from "../warehouse-study.ts";
import type { Estimate } from "./api";
import type { Option } from "./domain/applications.ts";
import { narrowAisles, rowsEdited } from "./domain/rows.ts";
import { conflicts, conflictWords } from "./domain/conflicts.ts";
import { elevationOf } from "./domain/elevation.ts";
import { cad, ownCosts, priceDate, regionWords, SECTIONS } from "./domain/estimate.ts";
import { byWords, ruleLines } from "./domain/rules.ts";
import type { Saved } from "./domain/types.ts";
import { verdict } from "./domain/verdict.ts";
import { areas } from "./domain/zones.ts";

const W = 297, H = 210, M = 16, NAVY = "#003144", TEAL = "#1f7a75", GREY = "#5b6a72";
const TINTS = { staging: "#f2c879", office: "#a9c3ea", mechanical: "#c5b3dc", picking: "#a8d8b9", packing: "#f0b3a0", other: "#c9c9c9" };
/** Rows moved by a person, or replaced by another layout: the reader must know they are not the usual drawing. */
const EDITED = "Changed by the author of this study: not the rows generated from the inputs";
const n = (v: number) => v.toLocaleString("en-CA", { maximumFractionDigits: 1 });

/** The study on paper: the answer, the plan with its areas, the elevation, the other systems and the budget. */
export function liteReport(saved: Saved, titles: { customer: string; location: string }, options: Option[], estimate?: Estimate) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }),
    { study, lite } = saved, b = study.building, v = verdict(study, lite, options), made = layout(study), edited = rowsEdited(study), narrow = narrowAisles(study), clash = conflicts(study), inWay = new Set(clash.columns.map((c) => `${c.x} ${c.z}`));
  let y = 0;
  const text = (value: string | string[], x: number, at: number, size = 10, { bold = false, color = "#17303b", right = false } = {}) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(color);
    doc.text(value, x, at, { align: right ? "right" : "left" });
  };
  const page = (title: string) => {
    if (y) doc.addPage();
    doc.setFillColor(NAVY).rect(0, 0, W, 18, "F");
    text(title, M, 11.8, 14, { bold: true, color: "#ffffff" });
    text(saved.name.slice(0, 70), W - M, 11.5, 9, { color: "#cfe0e5", right: true });
    text("Concept study, not an engineered design and not a quote. Checkpoint confirms the slab, the code, the capacity and the prices.", M, H - 7, 7.5, { color: GREY });
    y = 30;
  };
  const line = (value: string, x = M, wide = W - 2 * M, size = 10) => { const rows = doc.splitTextToSize(value, wide) as string[]; text(rows, x, y, size); y += rows.length * size * 0.46 + 1.6; };
  const row = (cells: [string, number, boolean?][], bold = false) => {
    if (y > H - 18) page("Continued");
    for (const [value, x, right] of cells) text(value, x, y, 9.5, { bold, right });
    doc.setDrawColor("#dbe3e6").setLineWidth(0.15).line(M, y + 2.4, W - M, y + 2.4);
    y += 7;
  };

  page("Warehouse study");
  line([titles.customer, titles.location, new Date().toLocaleDateString("en-CA")].filter(Boolean).join("  |  "));
  y += 3;
  doc.setFillColor({ fit: "#1c6b4a", small: "#8f5310", large: "#8f5310", incompatible: "#96342a", unknown: "#51636b" }[v.kind]).rect(M, y, W - 2 * M, 20, "F");
  text(v.title, M + 6, y + 8.5, 15, { bold: true, color: "#ffffff" });
  text(`${n(v.possible)} positions possible, ${n(v.asked)} asked`, M + 6, y + 15.3, 10, { color: "#ffffff" });
  y += 31;
  for (const [label, value] of [
    ["Building", `${lite.kind === "new" ? "New" : "Existing"}, ${n(b.length)} x ${n(b.width)} ft, ${n(b.height)} ft clear, ${n(Math.round(b.length * b.width))} sqft`],
    ["Columns", `${n(b.spacingY)} x ${n(b.spacingX)} ft${lite.confirmed.grid ? "" : ", assumed"}`],
    ["Storage", `${study.system}, ${truckOf(study).name} truck, ${n(truckOf(study).aisle)} ft aisles, ${made.rows} rows`],
    ...(edited ? [["Rows", EDITED]] : []),
  ]) { text(label, M, y, 10, { bold: true }); text(value, M + 36, y); y += 6.4; }
  y += 4;
  for (const c of v.checks) { text({ ok: "OK", problem: "Problem", unchecked: "Not checked" }[c.state], M, y, 9.5, { bold: true, color: { ok: "#1c6b4a", problem: "#96342a", unchecked: "#8f5310" }[c.state] }); text(c.label, M + 24, y, 9.5, { bold: true }); const at = y; line(c.detail, M + 64, W - 2 * M - 64, 9.5); y = Math.max(y, at + 6); }
  y += 3;
  for (const x of v.next) line(`Next: ${x}`, M, W - 2 * M, 9.5);

  page("Floor plan");
  // The length of the building runs across the sheet, the docks on the left.
  const k = Math.min((W - 2 * M - 62) / b.length, (H - y - 30) / b.width), px = (z: number) => M + z * k, py = (x: number) => y + x * k;
  doc.setFillColor("#f4f6f7").setDrawColor(NAVY).setLineWidth(0.6).rect(px(0), py(0), b.length * k, b.width * k, "FD");
  for (const z of study.zones ?? []) {
    doc.setFillColor(TINTS[z.kind]).rect(px(z.z), py(z.x), z.length * k, z.width * k, "F");
    const tall = z.width > z.length, room = (tall ? z.width : z.length) * k;
    doc.setFont("helvetica", "bold").setFontSize(Math.min(8, room / Math.max(6, z.name.length) / 0.2)).setTextColor("#17303b");
    doc.text(z.name, px(z.z + z.length / 2) + (tall ? 1 : 0), py(z.x + z.width / 2) + (tall ? doc.getTextWidth(z.name) / 2 : 1), { align: tall ? "left" : "center", angle: tall ? 90 : 0 });
  }
  doc.setFillColor("#24586b");
  for (const x of made.bays) doc.rect(px(x.z), py(x.x), x.depth * k, x.width * k, "F");
  for (const c of buildingResult(b).columns) doc.setFillColor(inWay.has(`${c.x} ${c.z}`) ? "#d92d20" : "#8a9499").rect(px(c.z - b.columnDepth / 2), py(c.x - b.columnWidth / 2), b.columnDepth * k, b.columnWidth * k, "F");
  text(`${n(b.length)} ft long, ${n(b.width)} ft wide${edited ? ". The rows were changed by the author of this study." : ""}`, px(0), py(b.width) + 6, 9);
  if (narrow.length) text(`Aisles too narrow for the truck: ${narrow.slice(0, 2).join(" ")}${narrow.length > 2 ? ` And ${narrow.length - 2} more.` : ""}`, px(0), py(b.width) + 11, 9, { color: "#96342a" });
  if (clash.columns.length) text(`${conflictWords(clash)} In red on the plan; the positions of this study are counted without them.`, px(0), py(b.width) + (narrow.length ? 16 : 11), 9);
  const side = W - M - 54;
  let at = y + 3;
  text("Areas", side, at, 11, { bold: true });
  for (const a of areas(b, study.zones)) { at += 6.6; text(a.name.slice(0, 26), side, at, 9); text(`${n(Math.round(a.sqft))} sqft`, W - M, at, 9, { right: true }); }

  page("Pallets and elevation");
  study.products.forEach((p, i) => {
    const e = elevationOf(study, p), x0 = M + i * 88, floor = y + 112, s = Math.min(70 / (e.width + 1), 104 / b.height), load = Math.max(p.width, p.palletWidth) / 12, gap = (e.width - 0.27 - e.pallets * load) / (e.pallets + 1);
    text(p.name.slice(0, 32), x0, y, 11, { bold: true });
    text(`${n(p.width)} x ${n(p.length)} x ${n(p.height)} in${p.weight ? `, ${n(p.weight)} lb` : ", weight not given"}`, x0, y + 5.4, 8.5, { color: GREY });
    doc.setDrawColor("#8a9ca6").setLineWidth(0.25).line(x0, floor - b.height * s, x0 + 74, floor - b.height * s).line(x0, floor, x0 + 74, floor);
    e.levels.forEach((up, level) => {
      if (level) doc.setFillColor("#d9782d").rect(x0, floor - up * s, e.width * s, 0.33 * s, "F");
      if (level || e.floor) for (let c = 0; c < e.pallets; c++) doc.setFillColor("#cfa873").rect(x0 + (0.27 + gap + c * (load + gap)) * s, floor - (up + p.height / 12) * s, load * s, (p.height / 12) * s, "F");
    });
    const top = (e.levels.at(-1) ?? 0) + 3;
    for (const x of [0, e.width]) doc.setFillColor("#24586b").rect(x0 + x * s, floor - top * s, 0.27 * s, top * s, "F");
    text(`${e.levels.length} levels, ${e.pallets} pallets wide`, x0, floor + 6, 9);
    if (p.rack && study.system === "Single Selective") text(`Beams of ${n(p.rack.beam)} in`, x0, floor + 11, 9);
    const got = made.allocations[i];
    text(`${n(got.allocated)} of ${n(p.demand)} positions placed`, x0, floor + 16, 9);
  });

  page("Systems compared, and budget");
  row([["System", M], ["Truck", M + 62], ["Aisle", M + 130, true], ["Positions", M + 160, true], ["", M + 168]], true);
  for (const o of options) row([[o.application.name, M], [o.application.truckName, M + 62], [`${n(o.aisle)} ft`, M + 130, true], [n(o.most), M + 160, true], [o.blocked[0]?.slice(0, 60) ?? (o.missing ? `${n(o.missing)} missing` : `${n(o.spare)} to spare`), M + 168]]);
  for (const o of options) if (o.caution) line(`${o.application.name}: ${o.caution}`, M, W - 2 * M, 9);
  y += 8;
  if (estimate) {
    row([["Budget, before tax", M], ["Range in CAD", M + 160, true]], true);
    for (const s of estimate.sections) row([[SECTIONS[s.id], M], [s.low === null ? "Not priced" : `${cad(s.low)} to ${cad(s.high!)}`, M + 160, true]]);
    for (const c of saved.costs) row([[`${c.label || "Other cost"} (given by the author)`, M], [cad(c.amount), M + 160, true]]);
    const own = ownCosts(saved);
    if (estimate.low || own) row([[estimate.complete ? "Total" : "Total of the priced lines only", M], [`${cad(estimate.low + own)} to ${cad(estimate.high + own)}`, M + 160, true]], true);
    text("Taxes, land, permits, engineering, fire protection, power and software are not included." + (estimate.low && priceDate(estimate) ? ` ${priceDate(estimate)}.` : "") + (regionWords(estimate) ? ` ${regionWords(estimate)}.` : ""), M, y + 2, 8.5, { color: TEAL });
  }

  page("Rules and assumptions");
  line("The proposals of this study come from these rules. An assumption is a working value that Checkpoint has not confirmed yet.");
  y += 2;
  for (const r of ruleLines()) { text(r.says, M, y, 9); text(byWords[r.by], W - M, y, 9, { right: true, color: r.by === "assumption" ? "#8f5310" : TEAL }); y += 6.4; }
  return doc;
}
