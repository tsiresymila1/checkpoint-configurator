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

const AREA = { x0: 76, x1: 800, top: 108, floor: 510 };
const JOIST = 95; // the highest the underside of a joist can be drawn
const HEAD = 18; // room above the highest load for the measures across the bay
const LEFT = 48, // room for a height dimension, left of a rack
  GAP = 12, // between two racks otherwise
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
  side?: boolean; // the view of the frame, across the aisle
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

/** The pallet as it is drawn on the sign: light-blue boards and three blocks, the fork openings left open. */
function pallet(d: jsPDF, x: number, top: number, w: number, h: number): void {
  const fill = rgb(PALETTE.palletPlastic),
    edge: RGB = [20, 50, 160];
  const board = h * 0.26,
    block = Math.min(w * 0.09, h * 1.1);
  box(d, x, top, w, board, fill, edge, 0.35);
  box(d, x, top + h - board, w, board, fill, edge, 0.35);
  for (const bx of [x, x + (w - block) / 2, x + w - block]) box(d, bx, top + board, block, h - 2 * board, fill, edge, 0.35);
}

/** A unit load: its overall height (with the pallet) in the corner, the maximum weight in the middle. */
function unit(d: jsPDF, x: number, y: number, w: number, h: number, overall: number, maxLoad?: number): void {
  box(d, x, y, w, h, LOAD, [40, 36, 20], 0.7);
  const small = Math.min(w / 6.5, h / 6, 7);
  if (overall > 0) text(d, `${fmt(overall)}"H`, x + small * 0.5, y + small * 1.25, small, INK, { bold: false, max: w - 2 });
  if (!maxLoad) return;
  const size = Math.min(w / 6.4, h / 4.4, 12);
  text(d, `${maxLoad.toLocaleString("en-US")} LBS`, x + w / 2, y + h / 2 + size * 0.15, size, INK, { align: "center", max: w - 4 });
  text(d, "MAXIMUM", x + w / 2, y + h / 2 + size * 1.3, size, INK, { align: "center", max: w - 4 });
}

/** An upright: blue, with its slots all the way up and its base plate on the floor. */
function post(d: jsPDF, x: number, w: number, H: number, k: number): void {
  const y = AREA.floor - H * k;
  box(d, x, y, w, H * k, FRAME, [8, 14, 70], 0.5);
  const step = Math.max(2, Math.ceil(2.6 / k));
  for (let h = 3; h < H - 1; h += step) {
    const sy = AREA.floor - h * k;
    for (const f of [0.22, 0.62]) box(d, x + w * f, sy, w * 0.16, Math.min(1.3, step * k * 0.5), [110, 130, 235]);
  }
  box(d, x - w * 0.55, AREA.floor - 1.8, w * 2.1, 1.8, [150, 156, 164], [60, 64, 72], 0.3);
}

/** A beam seen from the front, its wire mesh deck on top and the connectors on the uprights. */
function beam(d: jsPDF, x1: number, x2: number, y: number, h: number, pw: number, level: any, holes: number): void {
  box(d, x1, y, x2 - x1, h, BEAM, rgb(PALETTE.beamEdge), 0.5);
  line(d, x1 + 1, y + h * 0.68, x2 - 1, y + h * 0.68, rgb(PALETTE.beamEdge), 0.4);
  if (level.deck === "wire") {
    const mesh = Math.max(1.6, h * 0.34);
    box(d, x1 + 1, y - mesh, x2 - x1 - 2, mesh, [236, 214, 180], [140, 120, 100], 0.25);
    for (let wx = x1 + 3; wx < x2 - 2; wx += 2.6) line(d, wx, y - mesh, wx, y + h * 0.28, [120, 112, 104], 0.28);
  } else if (level.deck === "bars") {
    for (const f of [0.25, 0.75]) box(d, x1 + (x2 - x1) * f - 2, y - 1.6, 4, 1.6, [150, 156, 164], INK, 0.25);
  }
  const bw = Math.max(2.6, pw * 0.55),
    bh = h + 3;
  for (const bx of [x1 - bw * 0.7, x2 - bw * 0.3]) {
    box(d, bx, y - 1, bw, bh, [240, 188, 30], [60, 40, 0], 0.35);
    const n = Math.min(4, Math.max(2, holes));
    d.setFillColor(20, 20, 20);
    for (let i = 0; i < n; i++) d.circle((bx + bw / 2) * U, (y - 1 + (bh * (i + 0.5)) / n) * U, Math.min(bw / 4, bh / (n * 2.6)) * U, "F");
  }
}

function dimensionBelow(d: jsPDF, x1: number, x2: number, value: number): void {
  const dy = AREA.floor + 19;
  line(d, x1, AREA.floor + 9, x1, dy + 5, INK, 0.5);
  line(d, x2, AREA.floor + 9, x2, dy + 5, INK, 0.5);
  line(d, x1, dy, x2, dy, INK, 0.6);
  arrow(d, x1, dy, -1, 0);
  arrow(d, x2, dy, 1, 0);
  const mid = (x1 + x2) / 2;
  box(d, mid - 15, dy - 7, 30, 14, WHITE);
  text(d, `${fmt(value)}"`, mid, dy + 4, 10.5, DIM, { align: "center", max: 28 });
}

/** The bay type of a configuration, with the two frame heights: the end frame of a left or right end bay goes up to the
 *  top of the product, the other follows the middle-bay rule. */
export function bayOf(e: SignElevation): { label: string; left: number; right: number; end: "left" | "right" | null } {
  const H = Math.max(12, num(e.derived?.overall?.height, 96));
  const type = String(e.config?.bayType || "middle");
  const end = type === "left" || type === "right" ? type : null;
  const hEnd = num(e.derived?.Hend, H),
    hMid = num(e.derived?.Hmid, H);
  return {
    label: end ? `${end.toUpperCase()} END BAY` : "MIDDLE BAY",
    left: end === "left" ? hEnd : end === "right" ? hMid : H,
    right: end === "right" ? hEnd : end === "left" ? hMid : H,
    end,
  };
}

/** The ENNAT end-of-row protector at the foot of the end frame. */
function guard(d: jsPDF, middle: number, w: number, k: number): void {
  const h = 19.7 * k,
    x = middle - w / 2;
  box(d, x, AREA.floor - h, w, h, [43, 46, 51], [20, 22, 25], 0.4);
  for (let i = 0; i < 5; i++) box(d, x + w * 0.12, AREA.floor - h + (h * (i + 0.35)) / 5, w * 0.76, h / 14, [245, 198, 13]);
}

function title(d: jsPDF, name: string, mid: number, slot: number, note = ""): void {
  d.setFont("helvetica", "normal");
  d.setFontSize(13 * U);
  const tw = Math.min(slot, Math.max(d.getTextWidth(name) / U + 22, slot * 0.8));
  box(d, mid - tw / 2, 539, tw, note ? 29 : 23, CRIMSON);
  text(d, name, mid, note ? 553 : 555.5, 13, WHITE, { bold: false, align: "center", max: tw - 8 });
  if (note) text(d, note, mid, 564, 8, WHITE, { align: "center", max: tw - 8 });
}

const loadAt = (derived: any, level: number) => (derived.levelLoads ?? []).find((q: any) => q && q.level === level);
function loadSize(load: any): { ph: number; total: number } {
  const ph = load.palletType === "none" ? 0 : num(load.palletH, 5.5);
  return { ph, total: Math.max(ph + 1, num(load.loadH, ph + 40)) };
}

type Place = { left: number; width: number; pallet: number; total: number };

/** Where the loads of a level stand, in inches from the inner face of the left upright. */
function places(s: Shape, level: any): Place[] {
  const { config, derived } = s.e;
  const load = loadAt(derived, level.level);
  if (!load || level.organizer || (level.level === 0 && config.floorLoad === false)) return [];
  const n = Math.min(4, Math.max(1, Math.round(num(config.pallets, 2))));
  const { total } = loadSize(load);
  const given: any[] = derived.positions?.[level.level] ?? [];
  const width = Math.min(num(load.loadWidth, s.beam / (n + 1)), s.beam / n);
  const gap = (s.beam - n * width) / (n + 1);
  const all: Place[] = given.length
    ? given.map((p) => ({ left: num(p.x, 0) - num(p.width, width) / 2, width: num(p.width, width), pallet: num(p.palletLength, p.width), total: Math.max(1, num(p.total, total)) }))
    : Array.from({ length: n }, (_, q) => ({ left: gap * (q + 1) + width * q, width, pallet: num(load.palletLength, width), total }));
  // a tunnel takes away floor positions, from the left
  return level.level === 0 && (derived.tunnels ?? []).includes(0) ? all.slice(num(derived.rem, 0)) : all;
}

/** The gaps across a level: upright to load, load to load, load to upright. */
export function gapsAcross(beam: number, list: Array<{ left: number; width: number }>): number[] {
  if (!list.length) return [];
  return [list[0].left, ...list.slice(1).map((p, i) => p.left - list[i].left - list[i].width), beam - list.at(-1)!.left - list.at(-1)!.width];
}

/** From the top of a load to the underside of the beam above (none over the top level). */
export function clearanceOver(derived: any, level: any, total: number): number | null {
  const levels: any[] = derived.levels ?? [];
  const next = levels.find((l) => l.level === level.level + 1);
  if (!next) return null;
  const under = num(next.under, num(next.beamTop, 0) - num(derived.beamSize, 4));
  const surface = level.level === 0 ? 0 : num(level.base, num(level.beamTop, 0));
  return under - surface - total;
}

/** A measure written on white, so that it stays readable over the drawing. */
function tag(d: jsPDF, value: string, x: number, y: number, size: number, color: RGB = BLACK): void {
  d.setFont("helvetica", "bold");
  d.setFontSize(size * U);
  const w = d.getTextWidth(value) / U + 2;
  box(d, x - w / 2, y - size * 0.82, w, size * 1.02, WHITE);
  text(d, value, x, y, size, color, { align: "center" });
}

/** The chain of measures across the bay, above the highest loads: gap, load, gap, load, gap. */
function chain(d: jsPDF, from: number, beamIn: number, k: number, y: number, list: Place[]): void {
  const X = (v: number) => from + v * k;
  line(d, X(0), y, X(beamIn), y, INK, 0.5);
  const cuts = [0, ...list.flatMap((p) => [p.left, p.left + p.width]), beamIn];
  for (const c of cuts) {
    line(d, X(c), y - 4, X(c), y + 4, INK, 0.5);
    line(d, X(c) - 2, y + 2, X(c) + 2, y - 2, INK, 0.7);
  }
  gapsAcross(beamIn, list).forEach((g, i) => tag(d, `${fmt(g)}"`, X((cuts[2 * i] + cuts[2 * i + 1]) / 2), y - 5.5, 7.5, g < 0 ? CRIMSON : DIM));
  for (const p of list) tag(d, `${fmt(p.width)}"`, X(p.left + p.width / 2), y + 2.6, 7);
}

/** The store organizer: columns of fabric bins hanging on rails under the first beam. */
function organizer(d: jsPDF, s: Shape, from: number, clear: number, k: number): void {
  const { config, derived } = s.e;
  const levels: any[] = derived.levels ?? [];
  const floor = levels.find((l) => l.level === 0),
    above = levels.find((l) => l.level === 1);
  if (!floor?.organizer || !above) return;
  const binH = num(config.orgBinH, 12),
    open = num(floor.open, num(above.beamTop, 48)),
    fit = Math.max(1, Math.floor((open - 8) / binH));
  const rows = !config.orgRows || config.orgRows === "auto" ? Math.min(6, fit) : Math.min(num(config.orgRows, 3), fit);
  const cols = !config.orgCols || config.orgCols === "auto" ? Math.max(2, Math.round(s.beam / 12)) : Math.max(1, num(config.orgCols, 4));
  const colors: Record<string, string> = { grey: "#8a9199", blue: "#3f6fb5", green: "#4a9a6a", red: "#c0463d", yellow: "#e0b93a", black: "#2f3338" };
  const fabric = rgb(colors[String(config.orgColor)] ?? colors.grey);
  const top = AREA.floor - (num(floor.open, open) - 3) * k,
    h = rows * binH * k,
    cw = clear / cols;
  box(d, from, top - 2.4, clear, 2.4, [190, 196, 202], INK, 0.3);
  for (let c = 0; c < cols; c++) {
    box(d, from + c * cw + 0.5, top, cw - 1, h, fabric, [40, 44, 50], 0.5);
    for (let r = 0; r < rows; r++) {
      const y = top + r * binH * k;
      box(d, from + c * cw + 2, y + 1.5, cw - 4, binH * k - 4, [52, 58, 66]);
      if ((c * 3 + r * 5) % 4 !== 0) box(d, from + c * cw + 3, y + binH * k * 0.4, cw - 6, binH * k * 0.6 - 3, [205, 170, 118], [120, 90, 50], 0.25);
      box(d, from + c * cw + 2.5, y + binH * k - 3.2, cw - 5, 1.8, WHITE);
    }
  }
  tag(d, `STORE ORGANIZER - ${cols} x ${rows} bins of ${fmt(binH)}"`, from + clear / 2, Math.min(AREA.floor - 3, top + h + 9), 7, INK);
}

function elevation(d: jsPDF, s: Shape, x: number, k: number, maxLoad: number): void {
  const { config, derived } = s.e;
  const X = (v: number) => x + v * k;
  const Y = (v: number) => AREA.floor - v * k;
  const pw = Math.max(4, s.post * k);
  const right = X(s.outer);
  const bay = bayOf(s.e);
  post(d, X(0), pw, bay.left, k);
  post(d, right - pw, pw, bay.right, k);
  const clearX = X(0) + pw,
    clear = right - pw - clearX;
  const levels: any[] = derived.levels ?? [];
  const beamH = Math.max(3.5, num(derived.beamSize, 4) * k);
  const beams = levels.filter((l) => num(l.beamTop, 0) > 0);
  for (const l of beams) {
    const y = Y(num(l.beamTop, 0));
    beam(d, clearX, clearX + clear, y, beamH, pw, l, num(derived.bracket?.holes, 2));
    line(d, right + 1.5, y, right + 9, y, DIM, 0.7);
    text(d, `${fmt(num(l.beamTop, 0))}"`, right + 11, y + 4, 11, DIM, { bold: false, max: RIGHT - 11 });
  }
  if (beams.length) {
    // the height of the beam, measured on the lowest one
    const y = Y(num(beams[0].beamTop, 0)),
      bx = right + 4.5;
    line(d, bx, y, bx, y + beamH, INK, 0.6);
    for (const e of [y, y + beamH]) line(d, bx - 2.5, e, bx + 2.5, e, INK, 0.6);
    text(d, "Beam", right + 3, y + beamH + 9, 7.5, INK);
    text(d, `${fmt(num(derived.beamSize, 4))}"`, right + 3, y + beamH + 18, 8.5, INK);
  }
  organizer(d, s, clearX, clear, k);
  for (const l of levels) {
    if ((l.level === 0 && config.floorLoad === false) || l.organizer) continue;
    const base = l.level === 0 ? 0 : num(l.beamTop, 0);
    const load = loadAt(derived, l.level);
    if (!load) continue;
    const { ph } = loadSize(load);
    // on a beam with a deck, the pallet sits on the deck
    const lift = l.level > 0 && l.deck && l.deck !== "none" ? Math.max(1.6, beamH * 0.34) : 0;
    const list = places(s, l);
    list.forEach((p, q) => {
      const lx = clearX + p.left * k,
        lw = p.width * k,
        pl = Math.min(p.pallet * k, lw);
      if (ph > 0) pallet(d, lx + (lw - pl) / 2, Y(base + ph) - lift, pl, ph * k);
      unit(d, lx, Y(base + p.total) - lift, lw, (p.total - ph) * k, p.total, maxLoad);
      // from the top of the load to the underside of the beam above, on the first load of the level
      const over = q === 0 ? clearanceOver(derived, l, p.total) : null;
      if (over === null) return;
      const above = levels.find((u) => u.level === l.level + 1);
      const y1 = Y(num(above.beamTop, 0)) + beamH,
        y2 = Y(base + p.total) - lift,
        ax = lx + lw * 0.62;
      if (y2 - y1 > 1) {
        line(d, ax, y1, ax, y2, CRIMSON, 0.7);
        for (const e of [y1, y2]) line(d, ax - 3, e, ax + 3, e, CRIMSON, 0.7);
      }
      tag(d, `${fmt(over)}"`, ax + 12, (y1 + y2) / 2 + 2.8, 8, CRIMSON);
    });
  }
  // the gaps across: above the highest loads; a level that differs carries its own on the loads
  const loaded = levels.filter((l) => places(s, l).length);
  const highest = loaded.at(-1);
  if (highest) {
    const list = places(s, highest);
    const top = Math.max(s.H, ...list.map((p) => (highest.level === 0 ? 0 : num(highest.beamTop, 0)) + p.total));
    chain(d, clearX, s.beam, clear / s.beam, Y(top) - 12, list);
    const shown = gapsAcross(s.beam, list).map(fmt).join();
    for (const l of loaded.slice(0, -1)) {
      const own = places(s, l),
        gaps = gapsAcross(s.beam, own);
      if (gaps.map(fmt).join() === shown) continue;
      const y = Y((l.level === 0 ? 0 : num(l.beamTop, 0)) + 14);
      const cuts = [0, ...own.flatMap((p) => [p.left, p.left + p.width]), s.beam];
      gaps.forEach((g, i) => tag(d, `${fmt(g)}"`, clearX + (((cuts[2 * i] + cuts[2 * i + 1]) / 2) * clear) / s.beam, y, 7, DIM));
    }
  }
  if (bay.end && String(config.guard) === "ennat" && derived.guardModel)
    guard(d, bay.end === "left" ? X(0) + pw / 2 : right - pw / 2, Math.max(pw * 1.5, num(derived.guardModel.w, 4.1) * k), k);
  if (s.dim) vDimension(d, x - 24, Y(s.H), AREA.floor, s.H);
  // bay width (the beam length) and the name of the elevation
  dimensionBelow(d, X(0), right, s.beam);
  const mid = (X(0) + right) / 2;
  const frames = bay.left === bay.right ? "" : `  - frames ${fmt(bay.left)}" | ${fmt(bay.right)}"`;
  title(d, /^elevation\b/i.test(s.e.name) ? s.e.name : `Elevation ${s.e.name}`, mid, s.outer * k + GAP + 8, bay.label + frames);
}

/** The frames seen from the end of the row: uprights and bracing, the ends of the beams, the loads across the depth. */
function sideView(d: jsPDF, s: Shape, x: number, k: number): void {
  const { config, derived } = s.e;
  const Y = (v: number) => AREA.floor - v * k;
  const depth = num(derived.frameDepth, 42),
    rows = derived.b2b ? 2 : 1,
    flue = rows > 1 ? num(derived.flue, 8) : 0;
  const pw = Math.max(2.6, num(derived.postDepth, 3) * k);
  const blue: RGB = [60, 40, 220];
  const levels: any[] = derived.levels ?? [];
  const beamH = Math.max(3.5, num(derived.beamSize, 4) * k);
  for (let r = 0; r < rows; r++) {
    const x0 = x + r * (depth + flue) * k,
      x1 = x0 + depth * k;
    for (const l of levels) {
      const base = l.level === 0 ? 0 : num(l.beamTop, 0);
      if (l.organizer) {
        // the organizer from the side: its rows of bins, a little inside the frame
        const above = levels.find((u) => u.level === 1),
          binH = num(config.orgBinH, 12),
          open = num(l.open, num(above?.beamTop, 48)),
          rows = !config.orgRows || config.orgRows === "auto" ? Math.min(6, Math.max(1, Math.floor((open - 8) / binH))) : num(config.orgRows, 3);
        for (let r = 0; r < rows; r++) box(d, x0 + pw + 1, Y(open - 3 - r * binH), depth * k - 2 * pw - 2, binH * k - 1, [138, 145, 153], [40, 44, 50], 0.4);
        continue;
      }
      if (l.level === 0 && config.floorLoad === false) continue;
      const load = loadAt(derived, l.level);
      if (!load) continue;
      const { ph, total } = loadSize(load);
      const pd = num(load.palletDepth, depth * 0.95) * k,
        ld = num(load.loadDepth, depth) * k,
        mid = (x0 + x1) / 2;
      unit(d, mid - ld / 2, Y(base + total), ld, (total - ph) * k, 0); // its height is written over the bracing, below
      if (ph > 0) pallet(d, mid - pd / 2, Y(base + ph), pd, ph * k);
    }
    const panels = Math.max(2, Math.round(s.H / 48)),
      step = (s.H - 8) / panels;
    for (let i = 0; i <= panels; i++) {
      line(d, x0 + pw, Y(4 + i * step), x1 - pw, Y(4 + i * step), blue, 0.9);
      if (i < panels) line(d, i % 2 ? x1 - pw : x0 + pw, Y(4 + i * step), i % 2 ? x0 + pw : x1 - pw, Y(4 + (i + 1) * step), blue, 0.9);
    }
    post(d, x0, pw, s.H, k);
    post(d, x1 - pw, pw, s.H, k);
    // the ends of the beams, on the uprights
    for (const l of levels) if (l.level > 0) for (const bx of [x0, x1 - pw]) box(d, bx, Y(num(l.beamTop, 0)), pw, beamH, BEAM, rgb(PALETTE.beamEdge), 0.4);
    // the load heights again, over the bracing, so that they stay readable
    for (const l of levels) {
      const load = loadAt(derived, l.level);
      if (!load || (l.level === 0 && config.floorLoad === false) || l.organizer) continue;
      const { total } = loadSize(load),
        ld = num(load.loadDepth, depth) * k,
        lx = (x0 + x1 - ld) / 2,
        ly = Y((l.level === 0 ? 0 : num(l.beamTop, 0)) + total);
      box(d, lx + pw, ly + 1.5, 22, 9, LOAD);
      text(d, `${fmt(total)}"H`, lx + pw + 2, ly + 8.6, 7, INK, { bold: false, max: 19 });
    }
    dimensionBelow(d, x0, x1, depth);
  }
  if (flue) for (const h of [s.H * 0.3, s.H * 0.75]) box(d, x + depth * k, Y(h), flue * k, 2.4, [190, 40, 40], INK, 0.3);
  title(d, "Side View", x + (s.outer * k) / 2, s.outer * k + 30);
}

/** The concrete floor, with its aggregate. */
function concrete(d: jsPDF, x: number, w: number): void {
  box(d, x, AREA.floor, w, 8, [198, 200, 203], [90, 94, 100], 0.4);
  d.setDrawColor(80, 84, 90);
  d.setLineWidth(0.25 * U);
  for (let i = 0, gx = x + 5; gx < x + w - 6; i++, gx += 7) {
    const gy = AREA.floor + 2 + ((i * 5) % 4);
    if (i % 4 === 0) d.triangle(gx * U, (gy + 3) * U, (gx + 2) * U, gy * U, (gx + 4) * U, (gy + 3) * U, "S");
    else {
      d.setFillColor(90, 94, 100);
      d.circle(gx * U, (gy + 1) * U, 0.5 * U, "F");
    }
  }
}

function elevations(d: jsPDF, list: SignElevation[], info: SignInfo): void {
  const sh = shapes(list);
  // The side view of the highest frame, before the elevations.
  const high = sh.reduce((a, s) => (s.H > a.H ? s : a), sh[0]);
  const dv = high.e.derived ?? {};
  const across = dv.b2b ? 2 * num(dv.frameDepth, 42) + num(dv.flue, 8) : num(dv.frameDepth, 42);
  sh.unshift({ ...high, side: true, outer: across, dim: !high.ceiling });
  if (!high.ceiling && sh[1].H === high.H) sh[1] = { ...sh[1], dim: false };
  const tallest = Math.max(...sh.map((s) => s.top));
  const left = sh.map((s, i) => (s.dim || (s.ceiling && s.ceiling !== sh[i - 1]?.ceiling) ? LEFT : GAP));
  const right = sh.map((s) => (s.side ? GAP : RIGHT));
  const margins = left.reduce((a, v, i) => a + v + right[i], 0);
  const room = AREA.x1 - AREA.x0 - margins;
  const k = Math.min(room / sh.reduce((a, s) => a + s.outer, 0), (AREA.floor - AREA.top - HEAD) / tallest);
  const used = sh.reduce((a, s) => a + s.outer * k, margins);
  let x = AREA.x0 + (AREA.x1 - AREA.x0 - used) / 2;
  concrete(d, x, used);
  const starts = sh.map((s, i) => {
    const at = x;
    x += left[i] + s.outer * k + right[i];
    return at;
  });
  sh.forEach((s, i) => {
    if (!s.side) return elevation(d, s, starts[i] + left[i], k, info.maxLoadLb);
    sideView(d, s, starts[i] + left[i], k);
    if (s.dim) vDimension(d, starts[i] + left[i] - 24, AREA.floor - s.H * k, AREA.floor, s.H);
  });
  // One roof over the neighbouring racks that have the same clear height.
  for (let i = 0, j = 0; i < sh.length; i = j) {
    for (j = i + 1; j < sh.length && sh[j].ceiling === sh[i].ceiling; ) j++;
    const ceiling = sh[i].ceiling;
    if (!ceiling) continue;
    const y = Math.max(JOIST, AREA.floor - ceiling * k);
    joist(d, starts[i] + 2, j < sh.length ? starts[j] - 2 : x, y);
    vDimension(d, starts[i] + left[i] - 26, y, AREA.floor, ceiling, AREA.floor - ceiling * k < JOIST - 0.5);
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
