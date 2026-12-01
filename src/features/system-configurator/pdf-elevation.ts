import { jsPDF } from "jspdf";

/**
 * Client-side, dimensioned FRONT ELEVATION export for the selective racking
 * system. This module is intentionally isolated: it only reads the plain data
 * passed in and never reaches into the configurator internals.
 */
export type ElevationInput = {
  config: any;
  derived: any;
  bom?: Array<{ sec?: string; item?: string; qty?: any; spec?: string }>;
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
  heading = "SELECTIVE RACKING - FRONT ELEVATION",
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
  doc.text(heading, x + 2.4, y + 4.4);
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
/* side elevation                                                      */
/* ------------------------------------------------------------------ */

/** The view across the frame: the two posts, the beams, and on each level the pallet and its load, with the measures that
 *  matter (frame height and width, pallet height and clear height per level, clearance to the posts, overhang). */
function sideElevation(
  doc: jsPDF,
  v: { config: any; derived: any; levels: Level[]; heightIn: number; frameDepthIn: number; beamSizeIn: number; date: string },
): void {
  const d = v.derived;
  const loads: any[] = Array.isArray(d.levelLoads) ? d.levelLoads : [];
  const postD = clamp(num(d.postDepth, 3), 1, 12);
  const depth = Math.max(v.frameDepthIn, postD * 2 + 1);
  const H = Math.max(1, v.heightIn);
  pageChrome(doc, "DIMENSIONED SIDE ELEVATION", v.date, 2);

  // drawing area: left part of the sheet; the key measures sit in a table on the right
  const AX0 = 36,
    AX1 = 150,
    TOP = 26,
    BOT = 170;
  const k = Math.min((AX1 - AX0 - 40) / (depth * MM_PER_IN), (BOT - TOP) / (H * MM_PER_IN));
  const wMm = depth * MM_PER_IN * k,
    hMm = H * MM_PER_IN * k;
  const x0 = AX0 + 22 + (AX1 - AX0 - 44 - wMm) / 2;
  const yFloor = BOT - 8 + 0 * hMm;
  const X = (inX: number) => x0 + inX * MM_PER_IN * k;
  const Y = (inY: number) => yFloor - inY * MM_PER_IN * k;

  // floor
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.7);
  doc.line(x0 - 14, yFloor, x0 + wMm + 14, yFloor);
  // the two posts, with their bracing
  doc.setLineWidth(0.4);
  doc.setDrawColor(...STEEL);
  doc.setFillColor(...PALE);
  const pw = Math.max(1.2, postD * MM_PER_IN * k);
  doc.rect(X(0), Y(H), pw, hMm, "FD");
  doc.rect(X(depth) - pw, Y(H), pw, hMm, "FD");
  doc.setLineWidth(0.16);
  const panels = Math.max(2, Math.round(hMm / 20));
  for (let i = 0; i < panels; i++) {
    const ya = Y(H) + (hMm * i) / panels,
      yb = Y(H) + (hMm * (i + 1)) / panels;
    if (i % 2) doc.line(X(0) + pw, ya, X(depth) - pw, yb);
    else doc.line(X(0) + pw, yb, X(depth) - pw, ya);
    doc.line(X(0) + pw, ya, X(depth) - pw, ya);
  }
  // beams (their ends), pallets and loads
  const beamH = Math.max(0.9, v.beamSizeIn * MM_PER_IN * k);
  const rows: Array<{ label: string; pallet: string; clear: string }> = [];
  let sidePost = "";
  let overhang = "";
  v.levels.forEach((l) => {
    const load = loads.find((q) => q && q.level === l.level);
    if (l.level > 0 || l.beamTop > 0) {
      for (const bx of [X(0), X(depth) - Math.max(1.2, 2 * MM_PER_IN * k)]) {
        doc.setFillColor(...BEAM);
        doc.setDrawColor(170, 80, 12);
        doc.setLineWidth(0.2);
        doc.rect(bx, Y(l.beamTop), Math.max(1.2, 2 * MM_PER_IN * k), beamH, "FD");
      }
    }
    if (!load) return;
    const base = l.level === 0 ? 0 : l.beamTop;
    const ph = num(load.palletH, 5.5),
      pd = num(load.palletDepth, depth * 0.8),
      ld = num(load.loadDepth, pd),
      lh = Math.max(ph, num(load.loadH, ph));
    const cx = depth / 2;
    // pallet, then the load
    doc.setLineWidth(0.14);
    doc.setDrawColor(140, 98, 54);
    doc.setFillColor(...PALLET);
    doc.rect(X(cx - pd / 2), Y(base + ph), pd * MM_PER_IN * k, ph * MM_PER_IN * k, "FD");
    doc.setFillColor(212, 178, 130);
    doc.rect(X(cx - ld / 2), Y(base + lh), ld * MM_PER_IN * k, (lh - ph) * MM_PER_IN * k, "FD");
    const clear = l.opening;
    rows.push({ label: l.level === 0 ? "Floor" : `L${l.level}`, pallet: inch(ph), clear: inch(clear) });
    // pallet height (right of the load) and clear height of the level (further right)
    const right = X(depth) + 6;
    if (ph * MM_PER_IN * k > 2.2) vDim(doc, Y(base + ph), Y(base), X(cx + Math.max(pd, ld) / 2), right + 4, inch(ph), "right", 6.2);
    if (clear > 0 && clear * MM_PER_IN * k > 5) vDim(doc, Y(base + clear), Y(base), X(depth) + 1, right + 17, `${inch(clear)} clear`, "right", 6.6);
    // clearance from the load to the post (first level with a load) and overhang of the load past its pallet
    if (!sidePost) {
      const gap = (depth - 2 * postD - ld) / 2;
      sidePost = gap >= 0 ? `${inch(gap)} each side` : `none: the load is ${inch(-gap)} past the post face`;
      if (gap >= 0 && ld * MM_PER_IN * k > 3)
        hDim(doc, X(postD), X(cx - ld / 2), Y(base + lh * 0.5), Y(base + lh * 0.5), inch(gap), 6.4);
    }
    if (!overhang && ld > pd + 0.05) {
      overhang = `${inch((ld - pd) / 2)} each side (load ${inch(ld)} on a ${inch(pd)} pallet)`;
      hDim(doc, X(cx - ld / 2), X(cx - pd / 2), Y(base + ph + 0.5), Y(base + lh * 0.85), inch((ld - pd) / 2), 6.2);
    }
  });
  if (!overhang) overhang = "none: the load is within its pallet";
  // frame height (left) and frame width (below)
  vDim(doc, Y(H), yFloor, X(0), x0 - 12, `${inch(H)} (${ftIn(H)}) frame height`, "left", 7.6);
  hDim(doc, X(0), X(depth), yFloor, yFloor + 8, `${inch(depth)} frame width`, 8);

  // key measures table
  const tx = 168,
    tw = 119;
  doc.setFillColor(...INK);
  doc.rect(tx, TOP, tw, 7, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(...WHITE);
  doc.text("KEY MEASURES", tx + 3, TOP + 4.8);
  const line = (y: number, a: string, b: string, bold = false) => {
    doc.setDrawColor(...GRID);
    doc.setLineWidth(0.12);
    doc.line(tx, y + 6.2, tx + tw, y + 6.2);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.4);
    doc.setTextColor(104, 116, 128);
    doc.text(a, tx + 3, y + 4.2);
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setTextColor(...INK);
    const wrapped = doc.splitTextToSize(b, tw - 62) as string[];
    doc.text(wrapped, tx + tw - 3, y + 4.2, { align: "right" });
    return y + Math.max(6.4, wrapped.length * 3.6 + 2.8);
  };
  let y = TOP + 8;
  y = line(y, "Frame height", `${inch(H)} (${ftIn(H)})`, true);
  y = line(y, "Frame width (depth)", inch(depth), true);
  y = line(y, "Beam face", inch(v.beamSizeIn));
  y = line(y, "Product to post", sidePost || "-");
  y = line(y, "Overhang of the load", overhang);
  const pg = num(d.palletGap, NaN);
  y = line(y, "Product to product (pallet to pallet)", Number.isFinite(pg) ? inch(pg) : "-");
  y += 2;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.setTextColor(...STEEL);
  doc.text("PER LEVEL", tx + 3, y + 4);
  doc.setFont("helvetica", "normal");
  doc.text("Pallet height", tx + tw - 40, y + 4, { align: "right" });
  doc.text("Clear height", tx + tw - 3, y + 4, { align: "right" });
  y += 6;
  rows.forEach((r) => {
    if (y > 160) return;
    doc.setDrawColor(...GRID);
    doc.line(tx, y + 5.4, tx + tw, y + 5.4);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.4);
    doc.setTextColor(...INK);
    doc.text(r.label, tx + 3, y + 3.8);
    doc.setFont("helvetica", "normal");
    doc.text(r.pallet, tx + tw - 40, y + 3.8, { align: "right" });
    doc.text(r.clear, tx + tw - 3, y + 3.8, { align: "right" });
    y += 5.6;
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.6);
  doc.setTextColor(120, 130, 140);
  doc.text("Clear height: from the top of the beam (or the floor) to the underside of the beam above.", tx, 178);
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

/** Builds the document (front and side elevations); `downloadElevationPdf` saves it. */
export function buildElevationPdf(input: ElevationInput): { doc: jsPDF; filename: string } {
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
    subject: "Dimensioned front and side elevations",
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

  doc.addPage();
  sideElevation(doc, { config, derived, levels, heightIn, frameDepthIn, beamSizeIn, date });

  return { doc, filename };
}

export function downloadElevationPdf(input: ElevationInput): string {
  const { doc, filename } = buildElevationPdf(input);
  doc.save(filename);
  return filename;
}
