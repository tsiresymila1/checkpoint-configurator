import { jsPDF } from "jspdf";
import { PALETTE, rgb } from "./palette.ts";
import { SIGN_MARKS } from "./sign-marks.ts";

/**
 * The capacity sign of a project (Checkpoint Group template, 44 x 24 in): the elevation of every racking configuration
 * side by side with the maximum allowable load, the safety instructions and the project block. One document for all the
 * configurations; a new sheet only when they do not fit on one.
 */
export type SignElevation = {
  name: string;
  config: any;
  derived: any;
  /** Optional clear height of the building above this rack, in inches: draws the roof joist. */
  ceilingIn?: number;
};
export type SignInfo = {
  maxLoadLb: number;
  clientName: string;
  designedBy: string;
  storageSystem: string;
  phsrReference: string;
  siteAddress: string;
  projectId: string;
  drawingRef: string;
  approvalDate: string;
};

type RGB = [number, number, number];

export const SIGN_PAGE: [number, number] = [3168, 1728]; // points: 44 x 24 in
export const PER_SHEET = 5;
const U = SIGN_PAGE[0] / 1490; // the layout is written on a 1490 x 812 grid

const NAVY: RGB = rgb("#063b57");
const TEAL: RGB = rgb("#34bab0");
const YELLOW: RGB = rgb("#f2c838");
const CRIMSON: RGB = rgb("#b82030");
const BLACK: RGB = [0, 0, 0];
const WHITE: RGB = [255, 255, 255];
const INK: RGB = rgb(PALETTE.ink);
const FRAME: RGB = rgb(PALETTE.frame);
const BEAM: RGB = rgb(PALETTE.beam);
const LOAD: RGB = rgb(PALETTE.load);
const DIM: RGB = rgb(PALETTE.dimension);

const num = (v: any, fallback: number) => (Number.isFinite(+v) && v !== "" && v !== null ? +v : fallback);
const fmt = (v: number) => String(Math.round(v * 10) / 10);
function feet(v: number): string {
  const total = Math.round(v);
  const ft = Math.floor(total / 12),
    rest = total - ft * 12;
  return rest ? `[${ft}'-${rest}"]` : `[${ft}']`;
}

/** The heaviest unit load of the configurations: the allowable load of the sign can never be under it. */
export function heaviestLoad(list: SignElevation[]): number {
  return Math.max(0, ...list.flatMap((e) => (e.derived?.levelLoads ?? []).map((l: any, i: number) => (l && (i > 0 || e.config?.floorLoad !== false) ? num(l.wt, 0) : 0))));
}

/* drawing primitives, in grid units ---------------------------------- */

function box(d: jsPDF, x: number, y: number, w: number, h: number, fill: RGB, stroke?: RGB, line = 0.5, radius = 0): void {
  d.setFillColor(...fill);
  if (stroke) {
    d.setDrawColor(...stroke);
    d.setLineWidth(line * U);
  }
  const style = stroke ? "FD" : "F";
  if (radius) d.roundedRect(x * U, y * U, w * U, h * U, radius * U, radius * U, style);
  else d.rect(x * U, y * U, w * U, h * U, style);
}
function line(d: jsPDF, x1: number, y1: number, x2: number, y2: number, color: RGB = INK, width = 0.5): void {
  d.setDrawColor(...color);
  d.setLineWidth(width * U);
  d.line(x1 * U, y1 * U, x2 * U, y2 * U);
}
function text(d: jsPDF, value: string, x: number, y: number, size: number, color: RGB, o: { bold?: boolean; align?: "left" | "center" | "right"; max?: number; angle?: number } = {}): void {
  d.setFont("helvetica", o.bold === false ? "normal" : "bold");
  let s = size * U;
  d.setFontSize(s);
  if (o.max) {
    const w = d.getTextWidth(value);
    if (w > o.max * U) d.setFontSize((s *= (o.max * U) / w));
  }
  d.setTextColor(...color);
  d.text(value, x * U, y * U, { align: o.align ?? "left", ...(o.angle ? { angle: o.angle } : {}) });
}
function arrow(d: jsPDF, x: number, y: number, dx: number, dy: number): void {
  const L = 7,
    W = 2.4;
  d.setFillColor(...INK);
  d.triangle(x * U, y * U, (x - dx * L - dy * W) * U, (y - dy * L - dx * W) * U, (x - dx * L + dy * W) * U, (y - dy * L + dx * W) * U, "F");
}
function vDimension(d: jsPDF, x: number, top: number, bottom: number, value: number, broken = false): void {
  // A dimension that is not to scale (a roof higher than the drawing) has its upper part dashed.
  const cut = broken ? top + (bottom - top) * 0.6 : top;
  for (let y = top; y < cut; y += 16) line(d, x, y, x, Math.min(cut, y + 9), INK, 0.6);
  line(d, x, cut, x, bottom, INK, 0.6);
  line(d, x - 5, top, x + 5, top, INK, 0.5);
  arrow(d, x, top, 0, -1);
  arrow(d, x, bottom, 0, 1);
  const mid = (top + bottom) / 2;
  box(d, x - 22, mid - 13, 44, 26, WHITE);
  text(d, `${fmt(value)}"`, x, mid - 2, 9.5, DIM, { align: "center", max: 42 });
  text(d, feet(value), x, mid + 10, 9.5, DIM, { align: "center", max: 42 });
}

/** A roof joist (the underside is the clear height of the building). */
function joist(d: jsPDF, x1: number, x2: number, y: number): void {
  line(d, x1, y - 18, x2, y - 18, INK, 1.2);
  line(d, x1 + 22, y, x2 - 22, y, INK, 1.2);
  const panels = Math.max(1, Math.round((x2 - x1 - 22) / 30)),
    step = (x2 - x1 - 22) / panels;
  for (let i = 0; i < panels; i++) {
    const x = x1 + i * step;
    line(d, x, y - 18, x + 22, y, INK, 0.9);
    line(d, x + 22, y, x + step, y - 18, INK, 0.9);
  }
  line(d, x2 - 22, y, x2, y - 18, INK, 0.9);
}

/* elevations ---------------------------------------------------------- */

const AREA = { x0: 92, x1: 776, top: 108, floor: 510 };
const JOIST = 95; // the highest the underside of a joist can be drawn
const LEFT = 48, // room for the height dimension of a rack
  RIGHT = 32; // room for the beam heights

type Shape = {
  e: SignElevation;
  beam: number;
  post: number;
  outer: number;
  H: number;
  top: number; // highest point drawn, in inches
  ceiling: number;
  dim: boolean; // this rack carries its frame height (the first, and each change of height), when no roof is given
};

function shapes(list: SignElevation[]): Shape[] {
  let last = -1;
  return list.map((e) => {
    const dv = e.derived ?? {};
    const beam = Math.max(12, num(dv.beamLength, 96)),
      post = Math.max(1, num(dv.postWidth, 3)),
      H = Math.max(12, num(dv.overall?.height, 96));
    const levels: any[] = dv.levels ?? [];
    const top = Math.max(H, ...(dv.levelLoads ?? []).map((l: any) => (l ? num(levels.find((q) => q.level === l.level)?.beamTop, 0) + num(l.loadH, 0) + num(l.palletH, 0) : 0)));
    const ceiling = Math.max(0, num(e.ceilingIn, 0));
    const dim = !ceiling && Math.round(H) !== last;
    last = ceiling ? -1 : Math.round(H);
    return { e, beam, post, outer: beam + 2 * post, H, top, ceiling, dim };
  });
}

function elevation(d: jsPDF, s: Shape, x: number, k: number, maxLoad: number): void {
  const { config, derived } = s.e;
  const X = (v: number) => x + v * k;
  const Y = (v: number) => AREA.floor - v * k;
  const pw = Math.max(3, s.post * k);
  const right = X(s.outer);
  for (const px of [X(0), right - pw]) {
    box(d, px, Y(s.H), pw, s.H * k, FRAME, [10, 20, 80], 0.5);
    for (let h = 4; h < s.H - 2; h += 4) box(d, px + pw * 0.3, Y(h), pw * 0.4, Math.max(0.6, k), [6, 14, 60]);
    box(d, px - 2, AREA.floor - 2.5, pw + 4, 2.5, [200, 40, 120]);
  }
  const clearX = X(0) + pw,
    clear = right - pw - clearX;
  const levels: any[] = derived.levels ?? [];
  const beamH = Math.max(3, num(derived.beamSize, 4) * k);
  const n = Math.min(4, Math.max(1, Math.round(num(config.pallets, 2))));
  const tunnel = (derived.tunnels ?? []).includes(0) ? num(derived.rem, 0) : 0;
  const beams = levels.filter((l) => num(l.beamTop, 0) > 0);
  for (const l of levels) {
    if (l.level === 0 && config.floorLoad === false) continue;
    const base = l.level === 0 ? 0 : num(l.beamTop, 0);
    if (l.organizer) {
      const above = beams[0];
      if (above) box(d, clearX, Y(num(above.beamTop, 0)) + beamH, clear, Math.max(4, (num(l.open, 24) - 8) * k), [150, 156, 164], INK, 0.4);
      continue;
    }
    const load = (derived.levelLoads ?? []).find((q: any) => q && q.level === l.level);
    if (!load) continue;
    const ph = load.palletType === "none" ? 0 : num(load.palletH, 5.5);
    const total = Math.max(ph + 1, num(load.loadH, ph + 40));
    const lw = Math.min(num(load.loadWidth, s.beam / (n + 1)), s.beam / n) * k;
    const pl = Math.min(num(load.palletLength, lw / k) * k, lw);
    const gap = (clear - n * lw) / (n + 1);
    for (let p = l.level === 0 ? tunnel : 0; p < n; p++) {
      const lx = clearX + gap * (p + 1) + lw * p;
      if (ph > 0) {
        const px = lx + (lw - pl) / 2,
          h = ph * k;
        box(d, px, Y(base + ph), pl, h * 0.35, [70, 90, 235], [20, 30, 120], 0.3);
        for (const f of [0, 0.42, 0.84]) box(d, px + pl * f, Y(base + ph) + h * 0.35, pl * 0.16, h * 0.65, [70, 90, 235], [20, 30, 120], 0.3);
      }
      const ly = Y(base + total),
        lh = (total - ph) * k;
      box(d, lx, ly, lw, lh, LOAD, [90, 72, 10], 0.7);
      const size = Math.min(lw / 6.6, lh / 3.2, 12);
      text(d, `${maxLoad.toLocaleString("en-US")} LBS`, lx + lw / 2, ly + lh / 2, size, BLACK, { align: "center", max: lw - 3 });
      text(d, "MAXIMUM", lx + lw / 2, ly + lh / 2 + size * 1.15, size, BLACK, { align: "center", max: lw - 3 });
    }
  }
  for (const l of beams) {
    const y = Y(num(l.beamTop, 0));
    box(d, clearX - 1, y, clear + 2, beamH, BEAM, rgb(PALETTE.beamEdge), 0.5);
    if (l.deck === "wire") line(d, clearX, y - 0.6, clearX + clear, y - 0.6, [120, 130, 140], 0.9);
    for (const px of [X(0), right - pw]) box(d, px, y - 1, pw, beamH + 2, [40, 190, 90], [10, 100, 40], 0.3);
    line(d, right, y, right + 7, y, DIM, 0.7);
    text(d, `${fmt(num(l.beamTop, 0))}"`, right + 9, y + 3.5, 10, DIM, { max: RIGHT - 9 });
  }
  if (s.dim) vDimension(d, x - 24, Y(s.H), AREA.floor, s.H);
  // bay width (the beam length) and the name of the elevation
  const dy = AREA.floor + 21;
  line(d, X(0), AREA.floor + 8, X(0), dy + 5, INK, 0.5);
  line(d, right, AREA.floor + 8, right, dy + 5, INK, 0.5);
  line(d, X(0), dy, right, dy, INK, 0.6);
  arrow(d, X(0), dy, -1, 0);
  arrow(d, right, dy, 1, 0);
  const mid = (X(0) + right) / 2;
  box(d, mid - 17, dy - 7, 34, 14, WHITE);
  text(d, `${fmt(s.beam)}"`, mid, dy + 4, 10.5, DIM, { align: "center", max: 32 });
  const name = /^elevation\b/i.test(s.e.name) ? s.e.name : `Elevation ${s.e.name}`;
  const slot = Math.max(s.outer * k, 60) + LEFT / 2;
  d.setFont("helvetica", "normal");
  d.setFontSize(11 * U);
  const tw = Math.min(slot, d.getTextWidth(name) / U + 18);
  box(d, mid - tw / 2, 541, tw, 18, CRIMSON);
  text(d, name, mid, 554, 11, WHITE, { bold: false, align: "center", max: tw - 8 });
}

function elevations(d: jsPDF, list: SignElevation[], info: SignInfo): void {
  const sh = shapes(list);
  const tallest = Math.max(...sh.map((s) => s.top));
  const room = AREA.x1 - AREA.x0 - sh.length * (LEFT + RIGHT);
  const k = Math.min(room / sh.reduce((a, s) => a + s.outer, 0), (AREA.floor - AREA.top) / tallest);
  const used = sh.reduce((a, s) => a + s.outer * k + LEFT + RIGHT, 0);
  let x = AREA.x0 + (AREA.x1 - AREA.x0 - used) / 2;
  // the concrete floor
  box(d, x, AREA.floor, used, 7, [205, 208, 212], [90, 94, 100], 0.5);
  for (let gx = x + 4; gx < x + used - 4; gx += 9) box(d, gx, AREA.floor + 2 + ((gx * 7) % 3), 1.6, 1.2, [100, 104, 110]);
  const starts = sh.map((s) => {
    const at = x;
    x += s.outer * k + LEFT + RIGHT;
    return at;
  });
  sh.forEach((s, i) => elevation(d, s, starts[i] + LEFT, k, info.maxLoadLb));
  // One roof over the neighbouring racks that have the same clear height.
  for (let i = 0, j = 0; i < sh.length; i = j) {
    for (j = i + 1; j < sh.length && sh[j].ceiling === sh[i].ceiling; ) j++;
    const ceiling = sh[i].ceiling;
    if (!ceiling) continue;
    const y = Math.max(JOIST, AREA.floor - ceiling * k);
    joist(d, starts[i] + 2, j < sh.length ? starts[j] - 2 : x, y);
    vDimension(d, starts[i] + LEFT - 26, y, AREA.floor, ceiling, AREA.floor - ceiling * k < JOIST - 0.5);
  }
}

/* page furniture ------------------------------------------------------ */

function heading(d: jsPDF, value: string, x: number, width: number): void {
  box(d, x, 32, 8, 39, TEAL);
  text(d, value, x + 18, 67, 45, NAVY, { max: width });
}

type Icon = "stop" | "warn" | "must";
const INSTRUCTIONS: Array<[Icon, string[]]> = [
  ["stop", ["DO NOT CLIMB", "PALLET RACKING"]],
  ["stop", ["DO NOT ALTER THE", "STRUCTURE WITHOUT:", "-P.ENG. APPROVALS", "-SUPPLIER APPROVALS"]],
  ["warn", ["REPORT ALL", "DAMAGE TO:", "-RACKING SUPPLIER", "-MANAGEMENT"]],
  ["warn", ["IF IN DOUBT", "ALWAYS CONTACT", "THE SUPPLIER"]],
  ["must", ["ENSURE THE LOAD", "IS SECURED", "TO PALLETS"]],
  ["must", ["MAINTAIN REQUIRED", "CLEARANCE BETWEEN", "RACKING AND LOADS"]],
  ["must", ["LOADS MUST BE", "UNIFORMLY", "DISTRIBUTED (UDL)"]],
  ["must", ["POINT LOADS", "ARE PROHIBITED"]],
  ["must", ["REFER TO", "CSA A344:24", "RACKS USER GUIDE"]],
  ["must", ["CONDUCT REGULAR", "P.ENG. INSPECTIONS"]],
];

function icon(d: jsPDF, kind: Icon, cx: number, cy: number): void {
  if (kind === "stop") {
    d.setDrawColor(...CRIMSON);
    d.setLineWidth(3.6 * U);
    d.circle(cx * U, cy * U, 20 * U, "S");
    line(d, cx - 14, cy - 14, cx + 14, cy + 14, CRIMSON, 3.6);
    return;
  }
  if (kind === "warn") {
    d.setFillColor(...YELLOW);
    d.setDrawColor(...BLACK);
    d.setLineWidth(2.2 * U);
    d.triangle(cx * U, (cy - 21) * U, (cx - 24) * U, (cy + 20) * U, (cx + 24) * U, (cy + 20) * U, "FD");
    box(d, cx - 2.6, cy - 8, 5.2, 16, BLACK, undefined, 0, 2.4);
    d.setFillColor(...BLACK);
    d.circle(cx * U, (cy + 13.5) * U, 3.2 * U, "F");
    return;
  }
  d.setFillColor(...NAVY);
  d.circle(cx * U, cy * U, 22 * U, "F");
  box(d, cx - 3.2, cy - 14, 6.4, 19, WHITE, undefined, 0, 3);
  d.setFillColor(...WHITE);
  d.circle(cx * U, (cy + 11.5) * U, 3.8 * U, "F");
}

function instructions(d: jsPDF): void {
  heading(d, "SAFETY INSTRUCTIONS", 879, 500);
  INSTRUCTIONS.forEach(([kind, lines], i) => {
    const col = i % 2,
      y = 114 + Math.floor(i / 2) * 118;
    const bx = col ? 1226 : 959;
    icon(d, kind, bx - 38, y + 36);
    box(d, bx, y, 172, 74, kind === "stop" ? CRIMSON : kind === "warn" ? YELLOW : NAVY);
    const first = y + 37 - ((lines.length - 1) * 16) / 2 + 4.5;
    lines.forEach((l, j) => text(d, l, bx + 86, first + j * 16, 13, kind === "warn" ? BLACK : WHITE, { align: "center", max: 164 }));
  });
}

function marks(d: jsPDF): void {
  for (const [fill, evenOdd, path] of SIGN_MARKS) {
    d.setFillColor(...fill);
    d.path(path.map(([op, ...c]) => ({ op, c: c.map((v) => v * U) })));
    if (evenOdd) d.fillEvenOdd();
    else d.fill();
  }
}

function footer(d: jsPDF, info: SignInfo, logo: string | undefined, sheet: string): void {
  box(d, 0, 703, 1490, 109, NAVY);
  box(d, 92, 703, 247, 8, TEAL);
  if (logo) d.addImage(logo, "PNG", 87 * U, 716 * U, 262 * U, (262 / 595.28) * 141.39 * U, "cpg-logo", "FAST");
  else {
    text(d, "CHECKPOINT", 92, 757, 32, WHITE, { max: 248 });
    text(d, "GROUP", 340, 773, 13, TEAL, { bold: false, align: "right" });
  }
  const frame = (x: number, y: number, w: number, h: number) => {
    d.setDrawColor(...WHITE);
    d.setLineWidth(0.7 * U);
    d.roundedRect(x * U, y * U, w * U, h * U, 8 * U, 8 * U, "S");
  };
  marks(d);
  text(d, "CSA S354-23", 508, 757, 6.5, WHITE, { bold: false, align: "center", max: 52 });
  text(d, "MH16.1-2023", 508, 795, 6.5, WHITE, { bold: false, align: "center", max: 52 });
  const fields: Array<[string, string]> = [
    ["CLIENT NAME:", info.clientName],
    ["DESIGNED BY:", info.designedBy],
    ["STORAGE SYSTEM:", info.storageSystem],
    ["PHSR REFERENCE:", info.phsrReference],
    ["SITE ADDRESS:", info.siteAddress],
    ["PROJECT ID:", info.projectId],
    ["REFERENCE DWG #:", info.drawingRef],
    ["APPROVAL DATE:", info.approvalDate],
  ];
  fields.forEach(([label, value], i) => {
    const x = 547 + (i % 4) * 143.4,
      y = 713 + Math.floor(i / 4) * 49;
    frame(x, y, 134, 39);
    text(d, label, x + 10, y + 16, 10, WHITE);
    text(d, value || "-", x + 10, y + 30, 10, WHITE, { bold: false, max: 118 });
  });
  frame(1121, 713, 179, 88);
  ["+1-514-581-8951", "Support@checkpointgroup.ca", "320 Matheson Blvd W, Miss.ON", "www.checkpointgroup.ca"].forEach((l, i) =>
    text(d, l, 1150, 730 + i * 21.3, 10.5, WHITE, { bold: false, max: 144 }),
  );
  if (sheet) text(d, sheet, 1470, 796, 9, WHITE, { bold: false, align: "right" });
}

export function buildCapacitySignPdf(list: SignElevation[], info: SignInfo, logo?: string): { doc: jsPDF; filename: string; sheets: number } {
  if (!list.length) throw new Error("There is no configuration to put on the capacity sign.");
  if (!(info.maxLoadLb > 0)) throw new Error("Enter the maximum allowable load per pallet position.");
  const heavy = heaviestLoad(list);
  if (heavy > info.maxLoadLb + 0.5) throw new Error(`A product weighs ${Math.round(heavy).toLocaleString("en-US")} lb: more than the maximum allowable load entered.`);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: SIGN_PAGE });
  doc.setProperties({ title: "Capacity sign - safe working loads", creator: "System Configurator" });
  const sheets = Math.ceil(list.length / PER_SHEET);
  const size = Math.ceil(list.length / sheets);
  for (let i = 0; i < sheets; i++) {
    if (i) doc.addPage(SIGN_PAGE, "landscape");
    heading(doc, "SAFE WORKING LOADS", 92, 610);
    elevations(doc, list.slice(i * size, (i + 1) * size), info);
    box(doc, 92, 572, 669, 87, YELLOW);
    text(doc, `MAXIMUM ALLOWABLE ${info.maxLoadLb.toLocaleString("en-US")} LBS.`, 426, 608, 32, BLACK, { align: "center", max: 645 });
    text(doc, "U.D.L. PER PALLET POSITION", 426, 646, 32, BLACK, { align: "center", max: 645 });
    box(doc, 818, 11, 4, 680, TEAL);
    instructions(doc);
    footer(doc, info, logo, sheets > 1 ? `Sheet ${i + 1} of ${sheets}` : "");
  }
  const slug = (info.projectId || info.clientName || "project").replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return { doc, filename: `capacity-sign-${slug || "project"}.pdf`, sheets };
}
