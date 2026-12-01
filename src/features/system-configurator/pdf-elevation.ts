import { jsPDF } from "jspdf";

/**
 * Client-side, dimensioned FRONT ELEVATION export for the selective racking
 * system. This module is intentionally isolated: it only reads the plain data
 * passed in and never reaches into the configurator internals.
 */
export type ElevationInput = {
  config: any;
  derived: any;
  bom: Array<{ sec?: string; item?: string; qty?: any; spec?: string }>;
  skus?: any[];
};

type RGB = [number, number, number];
type Level = {
  level: number;
  opening: number;
  beamTop: number;
  deck: string;
  organizer: boolean;
};

const PAGE_W = 297; // A4 landscape, mm
const PAGE_H = 210;
const MM_PER_IN = 25.4;

const INK: RGB = [31, 45, 61];
const STEEL: RGB = [30, 95, 181];
const BEAM: RGB = [238, 123, 28];
const DIM: RGB = [14, 116, 144];
const GRID: RGB = [196, 205, 214];
const PALLET: RGB = [185, 140, 82];
const PALE: RGB = [234, 240, 245];
const WHITE: RGB = [255, 255, 255];

/** Finite number or fallback – keeps the drawing alive on sparse input. */
function num(v: any, fallback: number): number {
  const f = typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(f) ? f : fallback;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
function int(v: number, lo: number, hi: number): number {
  return Math.round(clamp(v, lo, hi));
}
function fmt(v: number): string {
  return (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
}
function inch(v: number): string {
  return `${fmt(v)}"`;
}
function ftIn(v: number): string {
  const feet = Math.floor(v / 12);
  return `${feet}' ${fmt(v - feet * 12)}"`;
}
function stamp(d: Date): string {
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fileStamp(d: Date): string {
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/* ------------------------------------------------------------------ */
/* dimension-line primitives                                           */
/* ------------------------------------------------------------------ */

function arrowH(doc: jsPDF, x: number, y: number, dir: 1 | -1, s = 1.9): void {
  doc.setFillColor(...DIM);
  doc.triangle(x, y, x - dir * s, y - s * 0.55, x - dir * s, y + s * 0.55, "F");
}
function arrowV(doc: jsPDF, x: number, y: number, dir: 1 | -1, s = 1.9): void {
  doc.setFillColor(...DIM);
  doc.triangle(x, y, x - s * 0.55, y - dir * s, x + s * 0.55, y - dir * s, "F");
}

/** Horizontal dimension with extension lines, inward arrows and a masked label. */
function hDim(
  doc: jsPDF,
  x1: number,
  x2: number,
  yFrom: number,
  yDim: number,
  label: string,
  size = 8,
): void {
  if (!(Math.abs(x2 - x1) > 2)) return;
  const over = yDim > yFrom ? 1.6 : -1.6;
  doc.setDrawColor(...DIM);
  doc.setLineWidth(0.16);
  doc.line(x1, yFrom, x1, yDim + over);
  doc.line(x2, yFrom, x2, yDim + over);
  doc.line(x1, yDim, x2, yDim);
  arrowH(doc, x1, yDim, -1);
  arrowH(doc, x2, yDim, 1);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(size);
  doc.setTextColor(...DIM);
  const w = doc.getTextWidth(label);
  const cx = (x1 + x2) / 2;
  doc.setFillColor(...WHITE);
  doc.rect(cx - w / 2 - 1.2, yDim - size * 0.62, w + 2.4, size * 0.95, "F");
  doc.text(label, cx, yDim - 1.3, { align: "center" });
}

/** Vertical dimension; labels are rotated 90° and live outside the rack. */
function vDim(
  doc: jsPDF,
  yTop: number,
  yBot: number,
  xFrom: number,
  xDim: number,
  label: string,
  side: "left" | "right",
  size = 8,
): void {
  if (!(Math.abs(yBot - yTop) > 2)) return;
  const over = side === "left" ? -1.6 : 1.6;
  doc.setDrawColor(...DIM);
  doc.setLineWidth(0.16);
  doc.line(xFrom, yTop, xDim + over, yTop);
  doc.line(xFrom, yBot, xDim + over, yBot);
  doc.line(xDim, yTop, xDim, yBot);
  arrowV(doc, xDim, yTop, -1);
  arrowV(doc, xDim, yBot, 1);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(size);
  doc.setTextColor(...DIM);
  const w = doc.getTextWidth(label);
  const tx = xDim + (side === "left" ? -3.4 : 3.4);
  const ty = (yTop + yBot) / 2;
  // Mask behind rotated text without covering the dimension line.
  doc.setFillColor(...WHITE);
  doc.rect(tx - 2.1, ty - w / 2 - 0.8, 4.2, w + 1.6, "F");
  doc.text(label, tx, ty, { angle: 90, align: "center" });
}

/* ------------------------------------------------------------------ */
/* page furniture                                                      */
/* ------------------------------------------------------------------ */

function pageChrome(doc: jsPDF, title: string, date: string, page: number): void {
  doc.setFillColor(...INK);
  doc.rect(0, 0, PAGE_W, 11, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...WHITE);
  doc.text("SELECTIVE RACKING", 10, 7.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(title, 82, 7.2);
  doc.text(date, PAGE_W - 10, 7.2, { align: "right" });
  doc.setDrawColor(...GRID);
  doc.setLineWidth(0.2);
  doc.line(10, PAGE_H - 11, PAGE_W - 10, PAGE_H - 11);
  doc.setFontSize(7);
  doc.setTextColor(110, 122, 134);
  doc.text(
    "Indicative layout only - verify against manufacturer load tables / RMI MH16.1 before issuing.",
    10,
    PAGE_H - 6,
  );
  doc.text(`Page ${page}`, PAGE_W - 10, PAGE_H - 6, { align: "right" });
}

function titleBlock(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  lines: Array<[string, string]>,
): void {
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.45);
  doc.rect(x, y, w, h, "FD");
  doc.setFillColor(...INK);
  doc.rect(x, y, w, 6.4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(...WHITE);
  doc.text("SELECTIVE RACKING - FRONT ELEVATION", x + 2.4, y + 4.4);
  const rh = (h - 6.4) / lines.length;
  lines.forEach(([k, v], i) => {
    const ry = y + 6.4 + i * rh;
    if (i) {
      doc.setDrawColor(...GRID);
      doc.setLineWidth(0.14);
      doc.line(x, ry, x + w, ry);
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(104, 116, 128);
    doc.text(k, x + 2.4, ry + 3.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.6);
    doc.setTextColor(...INK);
    doc.text(v, x + w - 2.4, ry + 3.5, { align: "right" });
  });
}

/* ------------------------------------------------------------------ */
/* BOM pages                                                           */
/* ------------------------------------------------------------------ */

function bomPages(doc: jsPDF, bom: ElevationInput["bom"], date: string): void {
  const rows = Array.isArray(bom) ? bom.filter((r) => r && typeof r === "object") : [];
  const X = 10;
  const COLS = [34, 70, 16, 157]; // section, item, qty, spec  (277 mm)
  const TOP = 30;
  const BOTTOM = PAGE_H - 18;
  let page = 2;
  let y = TOP;

  const header = (continued: boolean) => {
    pageChrome(doc, `BILL OF MATERIALS${continued ? " (cont.)" : ""}`, date, page);
    doc.setFillColor(...INK);
    doc.rect(X, 16, COLS.reduce((a, b) => a + b, 0), 10, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...WHITE);
    let cx = X;
    ["SECTION", "ITEM", "QTY", "SPECIFICATION"].forEach((t, i) => {
      doc.text(t, cx + 2, 22.3, { align: i === 2 ? "right" : "left" });
      cx += COLS[i];
    });
    y = TOP;
  };
  header(false);

  if (!rows.length) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor(120, 130, 140);
    doc.text("No bill-of-materials rows were provided.", X + 2, y + 6);
    return;
  }

  let section = "";
  rows.forEach((r) => {
    const sec = r.sec == null ? "" : String(r.sec);
    const item = r.item == null ? "" : String(r.item);
    const qty = r.qty == null ? "" : String(r.qty);
    const spec = r.spec == null ? "" : String(r.spec);
    const font = 7.6;

    if (sec !== section) {
      section = sec;
      const rh = 6.6;
      if (y + rh > BOTTOM) {
        doc.addPage();
        page += 1;
        header(true);
      }
      doc.setFillColor(...PALE);
      doc.rect(X, y, COLS.reduce((a, b) => a + b, 0), rh, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(...STEEL);
      doc.text(sec || "Unspecified section", X + 2, y + 4.4);
      y += rh;
      return;
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(font);
    const itemLines = doc.splitTextToSize(item, COLS[1] - 4) as string[];
    const specLines = doc.splitTextToSize(spec, COLS[3] - 4) as string[];
    const rh = Math.max(6, Math.max(itemLines.length, specLines.length) * 3.5 + 2.4);
    if (y + rh > BOTTOM) {
      doc.addPage();
      page += 1;
      header(true);
    }
    doc.setDrawColor(...GRID);
    doc.setLineWidth(0.12);
    doc.line(X, y + rh, X + COLS[0] + COLS[1] + COLS[2] + COLS[3], y + rh);
    doc.setTextColor(...INK);
    let cx = X;
    doc.text(sec, cx + 2, y + 4.2);
    cx += COLS[0];
    doc.setFont("helvetica", "normal");
    doc.text(itemLines, cx + 2, y + 4.2);
    cx += COLS[1];
    doc.setFont("helvetica", "bold");
    doc.text(qty, cx + COLS[2] - 2, y + 4.2, { align: "right" });
    cx += COLS[2];
    doc.setFont("helvetica", "normal");
    doc.setTextColor(96, 108, 120);
    doc.text(specLines, cx + 2, y + 4.2);
    y += rh;
  });
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

export function downloadElevationPdf(input: ElevationInput): string {
  const now = new Date();
  const date = stamp(now);
  const filename = `selective-racking-elevation-${fileStamp(now)}.pdf`;

  const derived = (input && input.derived && typeof input.derived === "object" ? input.derived : {}) as any;
  const config = (input && input.config && typeof input.config === "object" ? input.config : {}) as any;
  const overall = (derived.overall && typeof derived.overall === "object" ? derived.overall : {}) as any;

  let lengthIn = Math.max(0, num(overall.length, 0));
  const depthIn = Math.max(0, num(overall.depth, num(derived.frameDepth, 0)));
  let heightIn = Math.max(0, num(overall.height, 0));
  const beamLenIn = Math.max(0, num(derived.beamLength, 0));
  const frameDepthIn = Math.max(0, num(derived.frameDepth, depthIn));
  const beamSizeIn = clamp(num(derived.beamSize, 4), 1, 12);

  const rawLevels: any[] = Array.isArray(derived.levels) ? (derived.levels as any[]) : [];
  const levels: Level[] = rawLevels
    .filter((l: any): boolean => !!l && typeof l === "object")
    .map((l: any, i: number): Level => ({
      level: int(num(l.level, i), 0, 99),
      opening: Math.max(0, num(l.opening, 0)),
      beamTop: Math.max(0, num(l.beamTop, 0)),
      deck: typeof l.deck === "string" ? l.deck : "",
      organizer: !!l.organizer,
    }))
    .sort((a: Level, b: Level): number => a.beamTop - b.beamTop);

  const rawTunnels: any[] = Array.isArray(derived.tunnels) ? (derived.tunnels as any[]) : [];
  const tunnels: number[] = rawTunnels
    .filter((t: any): boolean => Number.isFinite(+t))
    .map((t: any): number => Math.round(+t));

  // Bay count: trust config, fall back to geometry.
  let bays = int(num(config.bays, 0), 1, 40);
  if (!num(config.bays, 0) && beamLenIn > 0 && lengthIn > 0) {
    bays = int(lengthIn / beamLenIn, 1, 40);
  }
  const effBeam = beamLenIn > 0 ? beamLenIn : lengthIn / bays;
  const postW = clamp(lengthIn - bays * effBeam, 0, 12) || clamp(effBeam * 0.03, 2, 4);
  if (!(lengthIn > 0)) lengthIn = bays * effBeam + postW;
  if (!(heightIn > 0)) {
    const top = levels.reduce((m: number, l: any) => Math.max(m, l.beamTop + l.opening), 0);
    heightIn = top > 0 ? top : 72;
  }

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.setProperties({
    title: "Selective racking - front elevation",
    subject: "Dimensioned elevation and bill of materials",
    creator: "System Configurator",
  });

  // ---- drawing frame / scale ----
  const DX0 = 30;
  const DX1 = 252; // reserve right gutter for per-level opening dims
  const TOP = 30;
  const FLOOR_MAX = 148; // reserve space below for horizontal dimensions
  const lenMm = lengthIn * MM_PER_IN;
  const hMm = heightIn * MM_PER_IN;
  const k = Math.min((DX1 - DX0) / (lenMm || 1), (FLOOR_MAX - TOP) / (hMm || 1));
  const drawW = lenMm * k;
  const drawH = hMm * k;
  const x0 = DX0 + ((DX1 - DX0) - drawW) / 2;
  const yTop = TOP + ((FLOOR_MAX - TOP) - drawH) / 2;
  const yFloor = yTop + drawH;
  const px = (inchX: number) => x0 + (inchX + postW / 2) * k;
  const py = (inchY: number) => yFloor - inchY * k;
  const frameXs = Array.from({ length: bays + 1 }, (_, i) => i * effBeam);

  pageChrome(doc, "DIMENSIONED FRONT ELEVATION", date, 1);

  // floor line + ground hatch
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.7);
  doc.line(x0 - 7, yFloor, x0 + drawW + 7, yFloor);
  doc.setDrawColor(...GRID);
  doc.setLineWidth(0.2);
  for (let gx = x0 - 6; gx <= x0 + drawW + 6; gx += 3.4) {
    doc.line(gx, yFloor, gx - 1.7, yFloor + 2.2);
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.6);
  doc.setTextColor(120, 130, 140);
  doc.text("F.F.L.", x0 - 7, yFloor - 1.4, { align: "right" });

  // upright frames at every bay boundary (with light bracing)
  const postPxW = Math.max(1.3, postW * k);
  frameXs.forEach((xc) => {
    const lx = px(xc) - postPxW / 2;
    const rx = lx + postPxW;
    doc.setFillColor(...PALE);
    doc.setDrawColor(...STEEL);
    doc.setLineWidth(0.45);
    doc.rect(lx, yTop, Math.max(1.1, rx - lx), drawH, "FD");
    doc.setDrawColor(...STEEL);
    doc.setLineWidth(0.16);
    const panels = Math.max(1, Math.round(drawH / 18));
    for (let p = 0; p < panels; p++) {
      const ya = yTop + (drawH * p) / panels;
      const yb = yTop + (drawH * (p + 1)) / panels;
      doc.line(lx, ya, rx, yb);
      doc.line(rx, ya, lx, yb);
    }
  });

  // horizontal beams at each beam level, spanning every bay
  const beamLevels = levels.filter((l) => l.beamTop > 0 && l.beamTop <= heightIn + 0.01);
  const beamPxH = Math.max(0.9, beamSizeIn * k);
  const beams: Array<{ top: number; bottom: number; inch: number }> = [];
  beamLevels.forEach((l) => {
    const top = py(l.beamTop);
    const bottom = top + beamPxH;
    beams.push({ top, bottom, inch: l.beamTop });
    for (let b = 0; b < bays; b++) {
      const bx = px(frameXs[b]);
      const bw = px(frameXs[b + 1]) - bx;
      doc.setFillColor(...BEAM);
      doc.setDrawColor(170, 80, 12);
      doc.setLineWidth(0.24);
      doc.rect(bx, top, bw, beamPxH, "FD");
    }
    // level tag
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.4);
    doc.setTextColor(...STEEL);
    doc.text(`L${l.level}`, x0 - 3, top + beamPxH * 0.75, { align: "right" });
  });

  // pallet blocks (only when pallet positions are actually configured)
  const pallets = int(num(config.pallets, 0), 0, 6);
  const skus = Array.isArray(input?.skus) ? input.skus : [];
  const skuW = skus.reduce((m: number, s: any) => {
    if (!s || typeof s !== "object") return m;
    return Math.max(m, num(s.l, 0), num(s.w, 0), num(s.length, 0), num(s.width, 0));
  }, 0);
  const skuH = skus.reduce((m: number, s: any) => {
    if (!s || typeof s !== "object") return m;
    return Math.max(m, num(s.h, 0), num(s.height, 0));
  }, 0);
  if (pallets > 0) {
    const clearIn = Math.max(0, effBeam - postW);
    const boxW = skuW > 0 ? Math.min(skuW, clearIn / (pallets + 1)) : clearIn / (pallets + 1.7);
    levels.forEach((l, li) => {
      if (li === 0 && config.floorLoad === false) return;
      const base = l.beamTop;
      const avail = l.opening > 0 ? l.opening : clearIn / 4;
      const boxH = Math.min(skuH > 0 ? skuH : avail * 0.55, avail * 0.85);
      if (boxH * k < 1.6 || boxW * k < 1.6) return;
      const gaps = (clearIn - pallets * boxW) / (pallets + 1);
      for (let b = 0; b < bays; b++) {
        if (li === 0 && tunnels.includes(b)) {
          const tx = px((frameXs[b] + frameXs[b + 1]) / 2);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(5.8);
          doc.setTextColor(...DIM);
          doc.text("TUNNEL", tx, py(base + avail * 0.45), { align: "center" });
          continue;
        }
        for (let p = 0; p < pallets; p++) {
          const leftIn = frameXs[b] + postW / 2 + gaps * (p + 1) + boxW * p;
          const bx = px(leftIn);
          const bw = boxW * k;
          const top = py(base + boxH);
          const bh = boxH * k;
          doc.setFillColor(...PALLET);
          doc.setDrawColor(140, 98, 54);
          doc.setLineWidth(0.14);
          doc.setFillColor(212, 178, 130);
          doc.rect(bx, top, bw, bh, "FD");
          doc.setDrawColor(...PALLET);
          doc.line(bx, top + bh * 0.45, bx + bw, top + bh * 0.45);
        }
      }
    });
  }

  // ---- dimensions ----
  // overall length
  hDim(doc, x0, x0 + drawW, yFloor, yFloor + 9, `OVERALL ${inch(lengthIn)} (${ftIn(lengthIn)})`, 8.4);
  // one-beam pitch, starting from the first frame centre
  if (bays > 0) {
    hDim(doc, px(frameXs[0]), px(frameXs[1]), yFloor, yFloor + 16, `BEAM ${inch(effBeam)} c/c`, 7.6);
    // clear opening between post faces
    const innerL = px(frameXs[0] + postW / 2);
    const innerR = px(frameXs[1] - postW / 2);
    const clearIn = Math.max(0, effBeam - postW);
    const underY = beams.length ? beams[0].bottom + 5 : yFloor - drawH * 0.18;
    hDim(doc, innerL, innerR, underY, underY, `${fmt(clearIn)}" clear`, 6.8);
  }
  // frame height (left) and per-level openings (right)
  vDim(doc, yTop, yFloor, x0 - 4, x0 - 13, `${inch(heightIn)} (${ftIn(heightIn)})`, "left", 8.2);
  const small = levels.length > 6 ? 6.4 : 7.4;
  levels.forEach((l) => {
    if (!(l.opening > 0)) return;
    const surface = l.beamTop;
    const yA = py(surface + l.opening);
    const yB = py(surface);
    if (yB - yA < 3) return;
    const label = `${l.level === 0 ? "FLOOR" : `L${l.level}`} ${fmt(l.opening)}" open`;
    vDim(doc, yA, yB, x0 + drawW + 3, x0 + drawW + 12, label, "right", small);
  });

  // bay labels
  for (let b = 0; b < bays; b++) {
    const tx = (px(frameXs[b]) + px(frameXs[b + 1])) / 2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    doc.setTextColor(120, 130, 140);
    doc.text(`BAY ${b + 1}`, tx, yFloor + 3.6, { align: "center" });
  }

  // ---- notes + title block ----
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...INK);
  doc.text("DRAWING NOTES", 10, 176);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(96, 108, 120);
  const notes = [
    `Beam face ${fmt(beamSizeIn)}"  |  frame depth ${fmt(frameDepthIn)}"  |  ${bays} bay${bays === 1 ? "" : "s"}`,
    `${levels.filter((l) => l.beamTop > 0).length} beam level(s) above floor  |  ${levels.length} openings`,
    tunnels.length ? `Tunnel bay(s): ${tunnels.map((t) => t + 1).join(", ")}` : "No tunnel bays configured",
    "All dimensions in inches; sheet plotted in mm. Not an engineered design.",
  ];
  notes.forEach((t, i) => doc.text(t, 10, 182 + i * 4));

  const scale = 25.4 / (k || 1);
  titleBlock(doc, 176, 168, 111, 28, [
    ["Date", date],
    ["System", "Selective racking"],
    ["Overall L x D x H", `${fmt(lengthIn)}" x ${fmt(depthIn || frameDepthIn)}" x ${fmt(heightIn)}"`],
    [
      "Beams / levels / scale",
      `${fmt(effBeam)}" / ${levels.filter((l) => l.beamTop > 0).length} / ${scale >= 1 ? `1:${Math.round(scale)}` : `${(1 / scale).toFixed(1)}:1`}`,
    ],
    ["Est. steel", Number.isFinite(num(derived.estSteelLb, NaN)) ? `${fmt(num(derived.estSteelLb, 0))} lb` : "-"],
  ]);

  bomPages(doc, input && Array.isArray(input.bom) ? input.bom : [], date);

  doc.save(filename);
  return filename;
}
