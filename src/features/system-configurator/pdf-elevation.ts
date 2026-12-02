import { jsPDF } from "jspdf";
import { PALETTE, rgb } from "./palette.ts";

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

const INK: RGB = rgb(PALETTE.ink);
const STEEL: RGB = rgb(PALETTE.frame);
const BEAM: RGB = rgb(PALETTE.beam);
const DIM: RGB = rgb(PALETTE.dimension);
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
/* front elevation                                                     */
/* ------------------------------------------------------------------ */

const LOAD: RGB = rgb(PALETTE.load);
const PALLET_BLUE: RGB = rgb(PALETTE.palletPlastic);
const PALLET_EDGE: RGB = rgb(PALETTE.palletEdge);
const RED: RGB = rgb(PALETTE.title);
const FRAME_BLUE: RGB = rgb(PALETTE.frame);
const BEAM_ORANGE: RGB = rgb(PALETTE.beam);
const NUM_BLUE: RGB = rgb(PALETTE.dimension);

/** A typical bay seen from the front, drawn like a rack sales elevation: blue uprights, orange beams with their decking,
 *  light-blue pallets under yellow loads marked with their height and maximum weight, the height of each beam on the right,
 *  the floor slab and a red title bar. */
function frontElevation(
  doc: jsPDF,
  v: { config: any; derived: any; levels: Level[]; heightIn: number; bays: number; beamLenIn: number; postW: number; beamSizeIn: number; date: string },
): void {
  const d = v.derived;
  const loads: any[] = Array.isArray(d.levelLoads) ? d.levelLoads : [];
  const n = int(num(v.config.pallets, 2), 1, 4);
  const H = Math.max(1, v.heightIn);
  const bayW = v.beamLenIn + v.postW; // post to post, outside to outside
  pageChrome(doc, "FRONT ELEVATION", v.date, 1);

  const AX0 = 28,
    AX1 = 262,
    TOP = 38, // room above the rack for the bay dimensions
    FLOOR = 160;
  const k = Math.min((AX1 - AX0 - 50) / (bayW * MM_PER_IN), (FLOOR - TOP) / (H * MM_PER_IN));
  const wMm = bayW * MM_PER_IN * k;
  const x0 = AX0 + (AX1 - AX0 - 50 - wMm) / 2 + 12;
  const X = (inX: number) => x0 + inX * MM_PER_IN * k;
  const Y = (inY: number) => FLOOR - inY * MM_PER_IN * k;
  const S = (inV: number) => inV * MM_PER_IN * k;

  // floor slab with its hatch
  doc.setFillColor(214, 218, 222);
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.3);
  doc.rect(x0 - 26, FLOOR, wMm + 52 + 36, 5.5, "FD");
  doc.setDrawColor(150, 158, 166);
  doc.setLineWidth(0.12);
  for (let gx = x0 - 24; gx < x0 + wMm + 60; gx += 4) doc.line(gx, FLOOR + 5.5, gx + 2.4, FLOOR + 0.5);

  // the uprights
  const pw = Math.max(1.6, S(v.postW));
  doc.setFillColor(...FRAME_BLUE);
  doc.setDrawColor(10, 24, 120);
  doc.setLineWidth(0.2);
  // The row-end frame of a left or right bay goes up to the top of the product; the other frame has the middle-bay rule.
  const bayType = String(v.config.bayType || "middle");
  const hEnd = num(d.Hend, H),
    hMid = num(d.Hmid, H);
  const hLeft = bayType === "left" ? hEnd : bayType === "right" ? hMid : H,
    hRight = bayType === "right" ? hEnd : bayType === "left" ? hMid : H;
  doc.rect(X(0), Y(hLeft), pw, S(hLeft), "FD");
  doc.rect(X(bayW) - pw, Y(hRight), pw, S(hRight), "FD");
  // the teardrop slots of the posts (every 2 in when the scale allows it) and the base plates
  doc.setFillColor(8, 20, 90);
  const slotStep = S(2) >= 1.3 ? 2 : 4;
  for (const [px0, hh] of [[X(0), hLeft], [X(bayW) - pw, hRight]] as Array<[number, number]>)
    for (let sy = 6; sy < hh - 3; sy += slotStep) doc.ellipse(px0 + pw / 2, Y(sy), Math.min(0.35, pw / 6), Math.min(0.55, S(0.5)), "F");
  doc.setFillColor(150, 158, 166);
  doc.setDrawColor(90, 98, 108);
  doc.setLineWidth(0.15);
  for (const px0 of [X(0), X(bayW) - pw]) doc.rect(px0 - S(1), FLOOR - S(0.5), pw + S(2), S(0.5), "FD");

  // levels: beam with decking, then the pallets with their loads
  const clear = bayW - 2 * v.postW;
  const beamH = Math.max(1.4, S(v.beamSizeIn));
  const beamLevels = v.levels.filter((l) => l.beamTop > 0 && l.beamTop <= H + 0.01);
  beamLevels.forEach((l) => {
    const top = Y(l.beamTop);
    doc.setFillColor(...BEAM_ORANGE);
    doc.setDrawColor(190, 90, 10);
    doc.setLineWidth(0.2);
    doc.rect(X(v.postW) - 0.8, top, S(clear) + 1.6, beamH, "FD");
    // C beam: the flanges show as two lines on the face
    if (String(d.bType) === "cchan") {
      doc.setDrawColor(190, 90, 10);
      doc.setLineWidth(0.12);
      doc.line(X(v.postW), top + 0.45, X(v.postW) + S(clear), top + 0.45);
      doc.line(X(v.postW), top + beamH - 0.45, X(v.postW) + S(clear), top + beamH - 0.45);
    }
    const lvl = v.levels.find((q) => q.beamTop === l.beamTop);
    if (lvl && lvl.deck === "wire") {
      // the wire mesh deck: the mesh on the top of the beam and, waterfall mounting, one wire every 4 in going down the
      // front face of the beam and bending back in an L (drop-in: the wires are inside, not seen from the front)
      doc.setDrawColor(168, 176, 184);
      doc.setLineWidth(0.25);
      doc.line(X(v.postW), top - 0.25, X(v.postW) + S(clear), top - 0.25);
      if (String(v.config.deckMount || "waterfall") !== "inside") {
        const drop = Math.min(beamH * 0.85, S(2.6));
        doc.setLineWidth(0.15);
        for (let wx = 2; wx < clear; wx += 4) {
          const xx = X(v.postW) + S(wx);
          doc.line(xx, top - 0.25, xx, top + drop);
          doc.line(xx, top + drop, xx + 0.5, top + drop);
        }
      }
    }
    // the beam height, to the right of the rack
    const y = top;
    doc.setDrawColor(...NUM_BLUE);
    doc.setLineWidth(0.25);
    doc.line(X(bayW) + 1, y, X(bayW) + 9, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(...NUM_BLUE);
    doc.text(inch(l.beamTop), X(bayW) + 11, y + 1.6);
  });

  v.levels.forEach((l) => {
    if (l.level === 0 && v.config.floorLoad === false) return;
    if (l.organizer) return; // drawn as the hanging bins of the organizer, below
    const load = loads.find((q) => q && q.level === l.level);
    if (!load) return;
    const base = l.level === 0 ? 0 : l.beamTop;
    const ph = num(load.palletH, 5.5);
    const lh = Math.max(ph + 1, num(load.loadH, ph + 40));
    const lw = num(load.loadWidth, clear / (n + 1));
    const pl = Math.min(num(load.palletLength, lw), clear / n);
    const gap = (clear - n * Math.max(lw, pl)) / (n + 1);
    for (let p = 0; p < n; p++) {
      const left = v.postW + gap * (p + 1) + Math.max(lw, pl) * p + (Math.max(lw, pl) - pl) / 2;
      // the pallet: a light-blue deck and two bearers
      const by = base + (l.level === 0 ? 0 : beamLevelHeight(v.beamSizeIn));
      const px = X(left),
        pwid = S(pl);
      drawPallet(doc, String(load.palletType || "wood"), px, Y(by), pwid, S(ph));
      // the load, yellow, with its height and weight
      const lx = X(left - (lw - pl) / 2),
        lwid = S(lw),
        ytop = Y(by + lh),
        lhgt = S(lh - ph);
      doc.setFillColor(...LOAD);
      doc.setDrawColor(120, 96, 20);
      doc.setLineWidth(0.3);
      doc.rect(lx, ytop, lwid, lhgt, "FD");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(Math.max(3.4, Math.min(7, lwid / 5)));
      doc.setTextColor(...INK);
      if (lwid > 8) doc.text(`${fmt(lh - ph)}"H`, lx + 1, ytop + 3);
      if (lwid > 8 && lhgt > 6) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(Math.max(3.6, Math.min(11, lwid / 3.4)));
        const wt = num(load.wt, 0);
        doc.text(wt > 0 ? `${Math.round(wt).toLocaleString("en-US")} LBS` : "LOAD", lx + lwid / 2, ytop + lhgt / 2 - 1, { align: "center" });
        doc.text("MAXIMUM", lx + lwid / 2, ytop + lhgt / 2 + 4.2, { align: "center" });
      }
    }
  });

  // The store organizer: bins hanging under the first beam, in the fabric colour chosen.
  const lvl1 = v.levels.find((q) => q.level === 1);
  if (lvl1 && v.levels.some((q) => q.level === 0 && q.organizer)) {
    const binH = num(v.config.orgBinH, 12);
    const open0 = v.levels.find((q) => q.level === 0)?.opening ?? 0;
    const rowsN = v.config.orgRows === "auto" || !v.config.orgRows ? Math.max(1, Math.min(6, Math.floor((open0 - 8) / binH))) : Math.min(num(v.config.orgRows, 3), Math.max(1, Math.floor((open0 - 8) / binH)));
    const colsN = v.config.orgCols === "auto" || !v.config.orgCols ? Math.max(2, Math.round(clear / 12)) : Math.max(1, num(v.config.orgCols, 4));
    const colors: Record<string, RGB> = { grey: [138, 145, 153], blue: [63, 111, 181], green: [74, 154, 106], red: [192, 70, 61], yellow: [224, 185, 58], black: [47, 51, 56] };
    const c = colors[String(v.config.orgColor || "grey")] || colors.grey;
    const ox = X(v.postW),
      oy = Y(lvl1.beamTop - num(d.beamH, v.beamSizeIn)),
      ow = S(clear),
      oh = S(rowsN * binH);
    doc.setFillColor(...c);
    doc.setDrawColor(40, 44, 50);
    doc.setLineWidth(0.15);
    doc.rect(ox, oy, ow, oh, "FD");
    doc.setDrawColor(235, 238, 240);
    doc.setLineWidth(0.18);
    for (let ci = 1; ci < colsN; ci++) doc.line(ox + (ow * ci) / colsN, oy, ox + (ow * ci) / colsN, oy + oh);
    for (let ri = 1; ri < rowsN; ri++) doc.line(ox, oy + (oh * ri) / rowsN, ox + ow, oy + (oh * ri) / rowsN);
  }

  // The brackets that fix every beam to the frame, as in 3D: the face that covers the slotted face of the post, with its
  // bolt holes (2 for the beams, 4 for a C beam) and what the safety pin puts in them.
  const br = d.bracket || { holes: 2, height: num(d.beamH, v.beamSizeIn), over: 0 };
  for (const l of beamLevels) {
    const bTop = l.beamTop + num(br.over, 0) + (num(br.over, 0) ? 0 : 0);
    for (const bx of [X(0), X(bayW) - pw]) {
      doc.setFillColor(...BEAM_ORANGE);
      doc.setDrawColor(150, 70, 8);
      doc.setLineWidth(0.2);
      doc.rect(bx, Y(bTop), pw, S(num(br.height, 3)), "FD");
      const nh = int(num(br.holes, 2), 1, 6);
      const rr = Math.min(0.7, pw / 4, S(num(br.height, 3)) / (nh * 2.6));
      for (let q = 0; q < nh; q++) {
        const cy = Y(bTop) + (S(num(br.height, 3)) * (q + 0.5)) / nh;
        const safety = String(v.config.safety || "none");
        if (safety === "none") {
          doc.setFillColor(60, 40, 20);
          doc.circle(bx + pw / 2, cy, rr * 0.8, "F");
        } else {
          doc.setFillColor(safety === "drop" ? 200 : 168, safety === "drop" ? 206 : 176, safety === "drop" ? 212 : 184);
          doc.setDrawColor(90, 98, 108);
          doc.setLineWidth(0.12);
          doc.circle(bx + pw / 2, cy, rr, "FD");
          if (safety === "hd") doc.circle(bx + pw / 2, cy, rr * 1.35, "D");
        }
      }
    }
  }

  // The ENNAT end-of-row protector on the end frame of a left or right bay.
  if (String(v.config.guard) === "ennat" && bayType !== "middle" && d.guardModel) {
    const gw = Math.max(pw, S(num(d.guardModel.w, 4.1))),
      gh = S(19.7),
      gx = (bayType === "left" ? X(0) + pw / 2 : X(bayW) - pw / 2) - gw / 2;
    doc.setFillColor(43, 46, 51);
    doc.setDrawColor(20, 22, 25);
    doc.setLineWidth(0.2);
    doc.rect(gx, FLOOR - gh, gw, gh, "FD");
    doc.setFillColor(245, 198, 13);
    for (let gi = 0; gi < 5; gi++) doc.rect(gx + gw * 0.12, FLOOR - gh + (gh * (gi + 0.35)) / 5, gw * 0.76, gh / 14, "F");
  }

  // dimensions: frame height and the clear height of each level (left), bay and clear opening (above)
  vDim(doc, Y(H), FLOOR, X(0), x0 - 22, `${inch(H)} (${ftIn(H)}) frame height`, "left", 7.2);
  v.levels.forEach((l) => {
    if (!(l.opening > 0)) return;
    const base = l.level === 0 ? 0 : l.beamTop;
    if (S(l.opening) < 6) return;
    vDim(doc, Y(base + l.opening), Y(base), X(0), x0 - 9, `${inch(l.opening)} clear`, "left", 6);
  });
  hDim(doc, X(0), X(bayW), Y(H), Y(H) - 7, `${inch(bayW)} bay (outside to outside)`, 7.2);
  hDim(doc, X(v.postW), X(bayW - v.postW), Y(H), Y(H) - 14, `${inch(clear)} clear opening`, 7.2);

  // red title bar
  const label = `Elevation - ${v.bays} bay${v.bays === 1 ? "" : "s"}, beams ${fmt(v.beamLenIn)}" c/c`;
  doc.setFillColor(...RED);
  doc.rect(x0 - 6, FLOOR + 11, wMm + 12 + 36, 10, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(14);
  doc.setTextColor(...WHITE);
  doc.text(label, x0 - 6 + (wMm + 12 + 36) / 2, FLOOR + 18, { align: "center" });
  doc.setFontSize(7.4);
  doc.setTextColor(...INK);
  const first = loads.find((q) => q);
  const facts = [
    `Frame ${fmt(H)}" high x ${fmt(d.frameDepth ?? 0)}" deep`,
    `${n} pallet${n === 1 ? "" : "s"} per bay level`,
    first ? `Pallet height ${inch(num(first.palletH, 0))}` : "",
    Number.isFinite(num(d.palletToPost, NaN)) ? `Product to post ${inch(num(d.palletToPost, 0))}` : "",
    Number.isFinite(num(d.palletGap, NaN)) ? `Product to product ${inch(num(d.palletGap, 0))}` : "",
  ].filter(Boolean);
  doc.text(facts.join("   |   "), x0 - 6, FLOOR + 27);
  doc.setFontSize(6.6);
  doc.setTextColor(110, 122, 134);
  doc.text("All dimensions in inches (feet and inches for the frame). Not an engineered design.", x0 - 6, FLOOR + 32);
}

/** The part of a beam level between the beam top and the pallet: nothing (the pallet sits on the beam). */
/** A pallet seen from the front, as it is built in 3D: a wooden block pallet (top deck, three blocks, base board, the
 *  fork openings open) or a CHEP plastic pallet (deck, three feet, floor rail). `yBase` is the floor of the pallet, `w` and
 *  `h` are in mm. */
function drawPallet(doc: jsPDF, type: string, x: number, yBase: number, w: number, h: number): void {
  if (type === "none") return; // no pallet under the load
  doc.setLineWidth(0.18);
  if (type === "chep-plastic") {
    doc.setFillColor(...PALLET_BLUE);
    doc.setDrawColor(...PALLET_EDGE);
    const deck = h * 0.34,
      floor = h * 0.1,
      foot = w * 0.22;
    doc.rect(x, yBase - h, w, deck, "FD");
    for (const fx of [x, x + (w - foot) / 2, x + w - foot]) doc.rect(fx, yBase - h + deck, foot, h - deck, "FD");
    doc.rect(x, yBase - floor, w, floor, "FD");
    return;
  }
  doc.setFillColor(201, 160, 98);
  doc.setDrawColor(120, 84, 40);
  const deck = Math.max(0.5, h * 0.13),
    base = Math.max(0.5, h * 0.13),
    bw = w * 0.15;
  doc.rect(x, yBase - h, w, deck, "FD");
  doc.rect(x, yBase - base, w, base, "FD");
  for (const bx of [x, x + (w - bw) / 2, x + w - bw]) doc.rect(bx, yBase - h + deck, bw, h - deck - base, "FD");
}
function beamLevelHeight(_beamSizeIn: number): number {
  return 0;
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
  doc.setDrawColor(10, 24, 120);
  doc.setFillColor(...FRAME_BLUE);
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
        doc.setFillColor(...BEAM_ORANGE);
        doc.setDrawColor(...rgb(PALETTE.beamEdge));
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
    doc.setDrawColor(...PALLET_EDGE);
    doc.setFillColor(...PALLET_BLUE);
    doc.rect(X(cx - pd / 2), Y(base + ph), pd * MM_PER_IN * k, ph * MM_PER_IN * k, "FD");
    doc.setFillColor(...LOAD);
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
      opening: Math.max(0, num(l.opening ?? l.open, 0)),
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

  frontElevation(doc, { config, derived, levels, heightIn, bays, beamLenIn: effBeam, postW, beamSizeIn, date });
  doc.addPage();
  sideElevation(doc, { config, derived, levels, heightIn, frameDepthIn, beamSizeIn, date });

  return { doc, filename };
}

export function downloadElevationPdf(input: ElevationInput): string {
  const { doc, filename } = buildElevationPdf(input);
  doc.save(filename);
  return filename;
}
