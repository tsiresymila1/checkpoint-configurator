import { underlayLength, type Underlay } from "./warehouse-underlay.ts";
import { fitBays, MOST_FEET, type Building, type Study, type Tunnel, type Zone } from "./warehouse-study.ts";

/** What the AI read on a plan. Boxes are in thousandths of the picture. It is a proposal: nothing is
 *  changed until the user applies it. */
type Box = { x0: number; y0: number; x1: number; y1: number };
export type Side = "left" | "right" | "top" | "bottom";
/** A building of the plan, or one unit of it. */
export type PlanSpace = {
  name?: string;
  kind?: "building" | "unit";
  building: Box | null;
  width_ft: number | null;
  length_ft: number | null;
  area_sqft?: number | null;
  clear_height_ft: number | null;
  column_spacing_x_ft: number | null;
  column_spacing_y_ft: number | null;
  /** Every bay from wall to wall, in order: left to right, and top to bottom. */
  bays_x_ft?: number[];
  bays_y_ft?: number[];
  bays_note?: string;
  dock_side?: Side | null;
  dock_doors?: number | null;
  drive_in_doors?: number | null;
  /** Rows of doors, along their wall: y for a left or right wall, x for the others. */
  docks?: { kind: "dock" | "drive_in"; side: Side; doors: number; start: number; end: number }[];
  /** Corners of the box that are outside the walls. */
  recesses?: Box[];
  zones: { kind: "office" | "dock" | "staging" | "obstacle"; label: string; box: Box }[];
};
export type PlanFindings = PlanSpace & { others?: PlanSpace[]; facts?: { label: string; value: string }[]; evidence: string[]; questions: string[] };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
/** Sizes to a hundredth of a foot: an inch counts for the columns. */
export const hundredth = (n: number) => Math.round(n * 100) / 100;
/** The layout has equal bays: as many as come closest to the bay written on the plan. Never a hair over, or one is lost. */
const equalBay = (size: number, bay: number) => Math.floor((size / Math.max(1, Math.round(size / bay))) * 1e6) / 1e6;
const WHOLE: Box = { x0: 0, y0: 0, x1: 1000, y1: 1000 };

/** Quarter turns clockwise that bring the wall of the docks to the top of the picture: the front wall. */
export const turnsFor = (side?: Side | null) => ({ top: 0, left: 1, bottom: 2, right: 3 })[side ?? "top"];
const turnPoint = (x: number, y: number, turns: number): [number, number] => (turns === 1 ? [1000 - y, x] : turns === 2 ? [1000 - x, 1000 - y] : turns === 3 ? [y, 1000 - x] : [x, y]);
const turnBox = (b: Box, turns: number): Box => {
  const [ax, ay] = turnPoint(b.x0, b.y0, turns),
    [cx, cy] = turnPoint(b.x1, b.y1, turns);
  return { x0: Math.min(ax, cx), y0: Math.min(ay, cy), x1: Math.max(ax, cx), y1: Math.max(ay, cy) };
};

const AROUND: Side[] = ["top", "right", "bottom", "left"];
/** Doors go with their wall. A quarter turn clockwise puts the left wall on top, and its bottom end on the left. */
function turnDocks(g: NonNullable<PlanSpace["docks"]>[number], turns: number) {
  const upright = g.side === "left" || g.side === "right",
    [a, b] = [g.start, g.end].map((at) => { const [x, y] = upright ? turnPoint(0, at, turns) : turnPoint(at, 0, turns); return upright === (turns % 2 === 1) ? x : y; });
  return { ...g, side: AROUND[(AROUND.indexOf(g.side) + turns) % 4], start: Math.min(a, b), end: Math.max(a, b) };
}

/** The same space on the picture turned so that its docks are on the front wall. */
export function turnSpace(s: PlanSpace, turns: number): PlanSpace {
  const across = turns % 2 === 1,
    [x, y] = across ? [s.bays_y_ft, s.bays_x_ft] : [s.bays_x_ft, s.bays_y_ft];
  return {
    ...s,
    // The order goes with the turn: what was at the bottom is now on the left, or on the right.
    bays_x_ft: turns === 1 || turns === 2 ? x && [...x].reverse() : x,
    bays_y_ft: turns === 2 || turns === 3 ? y && [...y].reverse() : y,
    building: s.building && turnBox(s.building, turns),
    docks: s.docks?.map((g) => turnDocks(g, turns)),
    recesses: s.recesses?.map((b) => turnBox(b, turns)),
    zones: s.zones.map((z) => ({ ...z, box: turnBox(z.box, turns) })),
    ...(across ? { width_ft: s.length_ft, length_ft: s.width_ft, column_spacing_x_ft: s.column_spacing_y_ft, column_spacing_y_ft: s.column_spacing_x_ft } : {}),
  };
}

/** The texts of the page (`x,y,angle text` lines) on the picture turned the same way. */
export const turnWords = (words: string, turns: number) =>
  words.split("\n").map((line) => {
    const m = /^(-?\d+),(-?\d+),(-?\d+) ([^]*)$/.exec(line);
    if (!m) return line;
    const [x, y] = turnPoint(+m[1], +m[2], turns), angle = +m[3] + turns * 90;
    return `${x},${y},${angle > 180 ? angle - 360 : angle} ${m[4]}`;
  }).join("\n");

/** What does not hold together in the figures read: worked out here, whatever the model says of itself. */
export function doubts(space: PlanSpace, plan: Pick<Underlay, "px" | "py">, width: number, length: number): string[] {
  const list: string[] = [],
    ft = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 1 }),
    area = width * length,
    b = space.building;
  if (space.area_sqft && Math.abs(area / space.area_sqft - 1) > 0.03) list.push(`${ft(width)} × ${ft(length)} ft makes ${ft(Math.round(area))} sqft, but the plan says ${ft(space.area_sqft)}.`);
  if (b) {
    const drawn = ((b.x1 - b.x0) * plan.px) / ((b.y1 - b.y0) * plan.py);
    if (Math.abs(Math.log((width / length) / drawn)) > 0.12) list.push("The sizes do not have the proportions of the outline on the picture: check which one is the width, and that both are of this building.");
  }
  for (const [asked, bays, size, way] of [[space.column_spacing_x_ft, space.bays_x_ft, width, "width"], [space.column_spacing_y_ft, space.bays_y_ft, length, "length"]] as const) {
    if (fitBays(bays ?? [], size)) continue;
    const sum = (bays ?? []).reduce((n, x) => n + x, 0),
      real = asked && asked <= size ? equalBay(size, asked) : 0,
      drawn = real ? ` Columns are drawn every ${ft(real)} ft: their exact places are not those of the plan.` : "";
    if (sum) list.push(`The bays read add up to ${ft(sum)} ft, not to the ${way} of ${ft(size)} ft.${drawn}`);
    else if (asked && real && Math.abs(real - asked) > 0.5) list.push(`Bays of ${ft(asked)} ft do not divide the ${way} evenly.${drawn}`);
  }
  return list;
}

/** The building, the placed plan and the zones kept free of racking, from what was read. `width` and
 *  `length` are the size of the building in feet, as read or as the user corrected them. */
export function applyFindings(study: Study, plan: Underlay, found: PlanSpace, width: number, length: number) {
  const box = found.building ?? WHOLE,
    w = clamp(hundredth(width), 50, MOST_FEET),
    l = clamp(hundredth(length), 50, MOST_FEET),
    scaleX = w / (box.x1 - box.x0),
    scaleZ = l / (box.y1 - box.y0);
  // The plan keeps its proportions: one scale, taken from the width, with the building's corner at the origin.
  const planWidth = 1000 * scaleX,
    placed: Underlay = { ...plan, width: planWidth, x: 0, z: 0 };
  placed.x = -(box.x0 / 1000) * planWidth;
  placed.z = -(box.y0 / 1000) * underlayLength(placed);
  const along = fitBays(found.bays_y_ft ?? [], l),
    over = fitBays(found.bays_x_ft ?? [], w);
  const building: Building = {
    ...study.building,
    width: w,
    length: l,
    ...(found.clear_height_ft ? { height: found.clear_height_ft } : {}),
    gridX: along?.bays,
    gridY: over?.bays,
    spacingX: along ? along.usual : found.column_spacing_y_ft ? equalBay(l, found.column_spacing_y_ft) : Math.min(l, study.building.spacingX),
    spacingY: over ? over.usual : found.column_spacing_x_ft ? equalBay(w, found.column_spacing_x_ft) : Math.min(w, study.building.spacingY),
  };
  const zones: Tunnel[] = found.zones.map((zone, i) => {
    const x0 = clamp((zone.box.x0 - box.x0) * scaleX, 0, w),
      x1 = clamp((zone.box.x1 - box.x0) * scaleX, 0, w),
      z0 = clamp((zone.box.y0 - box.y0) * scaleZ, 0, l),
      z1 = clamp((zone.box.y1 - box.y0) * scaleZ, 0, l);
    return { id: `ai-${i}-${Math.round(x0)}-${Math.round(z0)}`, x: x0, z: z0, length: x1 - x0, width: z1 - z0, dir: "x" as const };
  });
  // The same areas with what they are, for the screens that keep zones.
  const areas: Zone[] = zones.map((t, i) => {
    const { kind, label } = found.zones[i];
    return { id: t.id, kind: kind === "office" ? "office" : kind === "obstacle" ? "other" : "staging", name: label || kind, x: t.x, z: t.z, width: t.length, length: t.width };
  });
  const large = (n: { length: number; width: number }) => n.length >= 2 && n.width >= 2;
  return { building, plan: placed, zones: zones.filter(large), areas: areas.filter(large) };
}
