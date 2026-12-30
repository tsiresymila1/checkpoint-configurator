import { storageRules } from "./warehouse-systems.ts";
import { beamFor, selectiveBay, type Rack } from "./warehouse-rack.ts";
export type { Rack };
/** The space left between two bays of a row (ft): a bay and it make one frame pitch. */
const GAP = 0.35;
/** Kept free under the roof over the load of a linked rack (ft), for the sprinklers. */
const ROOF = 1.5;
export const RULES = "warehouse-concept-3";
/** The most a building can measure (ft): distribution centres go over 1,000. */
export const MOST_FEET = 2000;
export type Building = {
  length: number;
  width: number;
  height: number;
  spacingX: number;
  spacingY: number;
  columnWidth: number;
  columnDepth: number;
  columnGap: number;
  front: number;
  back: number;
  left: number;
  right: number;
  /** The bays one by one, when they are not equal: along the length from the front wall, and along the width from the left
   *  wall. Used while they fill that side and hold its spacing: another size or spacing goes back to equal bays. */
  gridX?: number[];
  gridY?: number[];
};
export type Product = {
  sourceSkuId?: string;
  id: string;
  name: string;
  width: number;
  length: number;
  height: number;
  demand: number;
  /** Rack levels asked for. 0 = automatic: as many as the clear height and the truck's reach allow. */
  levels: number;
  mode: "single" | "double" | "auto";
  pallet: string;
  palletWidth: number;
  palletLength: number;
  /** Weight of the loaded pallet (lb), from the SKU Wizard. */
  weight?: number;
  /** The System Configurator configuration this product is stored in (single selective). */
  rack?: Rack;
};
export type Shift = {
  id: string;
  name: string;
  inbound: number;
  outbound: number;
  hours: number;
  operators: number;
};
export type Study = {
  version: 1;
  building: Building;
  products: Product[];
  shifts: Shift[];
  days: number;
  truckCapacity: number;
  truck: string;
  system: string;
  /** SKU Wizard products taken off this study on purpose: they are not brought back by the link with the SKU Wizard. */
  dismissedSkuIds?: string[];
  /** Rack rows placed by hand in the 3D view (design mode). Used only while `rowsKey` still matches the inputs. */
  rows?: RackRow[];
  rowsKey?: string;
  /** Tunnels through the racking: no bay is placed where one passes. */
  tunnels?: Tunnel[];
  /** Areas of the floor used for something else than storage: no bay is placed there. */
  zones?: Zone[];
  /** The aisle asked for (ft). Absent: the one of the truck. */
  aisle?: number;
  /** Rows of a one-sided system drawn back to back, with no column standing in an aisle. Absent: one aisle for each row. */
  paired?: boolean;
};
export type ZoneKind = "staging" | "office" | "mechanical" | "picking" | "packing" | "other";
/** A rectangle of the floor, in feet: x across the width, z along the length. */
export type Zone = { id: string; kind: ZoneKind; name: string; x: number; z: number; width: number; length: number };
/** One row of racks the designer placed: x across the width, z0..z1 along the length, in feet. */
export type RackRow = {
  id: string;
  /** What the person calls this row (an aisle, a zone). Absent: "Row n". */
  name?: string;
  productId: string;
  x: number;
  z0: number;
  z1: number;
  /** Stretches of the row left empty (a bay taken out), as z0..z1 in feet along the building. */
  gaps?: { z0: number; z1: number; trim?: boolean }[];
  /** Bay width of this row: pallets per beam. Absent: as the product says. */
  bay?: 1 | 2 | 3;
  /** Rack levels of this row. Absent: as the product says. */
  levels?: number;
  /** false: no pallet stands on the floor, under the first beam. */
  floor?: boolean;
  /** Protectors at both ends of the row. */
  guards?: boolean;
  /** Turned a quarter round: the row runs along the width of the building. It is kept in its own frame, with x across the row
   *  and z along it, which here are the building's length and width: see `rowBox`. */
  turned?: boolean;
  /** Frames whose feet are cut: the frame standing at `z` (an end of a bay) is free of posts up to `clear` feet. */
  frames?: { z: number; clear: number }[];
  /** Settings of single bays, over those of the row. */
  edits?: BayEdit[];
};
/** A rectangle of a row's own frame (x across, z along) on the floor of the building (x across the width, z along the length). */
export const floorRect = (turned: boolean | undefined, x: number, z: number, across: number, along: number) =>
  turned ? { x0: z, x1: z + along, z0: x, z1: x + across } : { x0: x, x1: x + across, z0: z, z1: z + along };
/** The floor a row covers, given its width across. */
export const rowBox = (r: RackRow, width: number) => floorRect(r.turned, r.x, r.z0, width, r.z1 - r.z0);
/** The name of a row of a layout. */
export const rowName = (rows: RackRow[], index: number) => rows[index]?.name?.trim() || `Row ${index + 1}`;
/** `z` is a point inside the first pallet of the bay. */
export type BayEdit = { z: number; bay?: 1 | 2 | 3; levels?: number; floor?: boolean; shelves?: Record<number, Shelf> };
/** What a load stands on, on the beams. Absent: the usual pallet supports. */
export type Deck = "mesh" | "solid" | "none";
/** One level of one bay: another product, another beam height (feet), another deck. Level 0 is the floor. */
export type Shelf = { productId?: string; at?: number; deck?: Deck; cells?: Record<number, string> };
/** A passage through the racking, a rectangle on the floor. `dir` is the way it runs: "x" across the rows, "z" along them. */
export type Tunnel = {
  id: string; x: number; z: number; length: number; width: number; dir: "x" | "z";
  /** Free height of the passage (ft): the racking stays above it. Absent: nothing is stored there at any height. */
  clear?: number;
};
/** The floor a tunnel covers. */
export const tunnelRect = (t: Tunnel) =>
  t.dir === "x"
    ? { x0: t.x, x1: t.x + t.length, z0: t.z, z1: t.z + t.width }
    : { x0: t.x, x1: t.x + t.width, z0: t.z, z1: t.z + t.length };
/** The tunnel turned a quarter round its centre. */
export const rotateTunnel = (t: Tunnel): Tunnel => {
  const r = tunnelRect(t),
    cx = (r.x0 + r.x1) / 2,
    cz = (r.z0 + r.z1) / 2,
    dir = t.dir === "x" ? "z" : "x",
    next = { ...t, dir } as Tunnel,
    nr = tunnelRect({ ...next, x: 0, z: 0 });
  return { ...next, x: cx - nr.x1 / 2, z: cz - nr.z1 / 2 };
};
export const trucks = [
  {
    id: "counter",
    name: "Counter Balance",
    aisle: 12,
    cycle: 120,
    lift: 240,
    load: 5000,
    floor: "Standard industrial floor",
  },
  {
    id: "single",
    name: "Single Reach",
    aisle: 9,
    cycle: 144,
    lift: 360,
    load: 4500,
    floor: "Level industrial floor",
  },
  {
    id: "double",
    name: "Double Reach",
    aisle: 9.5,
    cycle: 165,
    lift: 360,
    load: 4000,
    floor: "Level industrial floor",
  },
  {
    id: "vna",
    name: "VNA",
    aisle: 6,
    cycle: 180,
    lift: 540,
    load: 3500,
    floor: "Specialist floor flatness and guidance required",
  },
];
/** The truck of a study, with the aisle asked for. */
export const truckOf = (s: Study) => {
  const truck = trucks.find((t) => t.id === s.truck)!;
  return s.aisle ? { ...truck, aisle: s.aisle } : truck;
};
/** The end of the zones a rectangle would touch, along the building; undefined when it touches none. `room` is kept free around them. */
export function zoneEnd(s: Study, x: number, z: number, width: number, depth: number, room = 0) {
  const ends = (s.zones ?? [])
    .filter((a) => x < a.x + a.width + room - 1e-6 && x + width > a.x - room + 1e-6 && z < a.z + a.length + room - 1e-6 && z + depth > a.z - room + 1e-6)
    .map((a) => a.z + a.length + room);
  return ends.length ? Math.max(...ends) : undefined;
}
export const systems = [
  "Single Selective",
  "Double Deep",
  "Push Back",
  "Drive In",
  "Pallet Flow",
  "2 Way Shuttle",
  "4 Way Shuttle",
];
export const product = (): Product => ({
  id: crypto.randomUUID(),
  name: "Product",
  width: 40,
  length: 48,
  height: 48,
  demand: 500,
  levels: 0,
  mode: "auto",
  pallet: "CHEP GMA",
  palletWidth: 40,
  palletLength: 48,
});
export const shift = (index = 0): Shift => ({
  id: crypto.randomUUID(),
  name:
    ["Morning", "Afternoon", "Night", "Weekend"][index] ?? `Shift ${index + 1}`,
  inbound: index === 0 ? 100 : 80,
  outbound: index === 0 ? 150 : 120,
  hours: 8,
  operators: 4,
});
export function newStudy(): Study {
  return {
    version: 1,
    building: {
      length: 500,
      width: 400,
      height: 22,
      spacingX: 20,
      spacingY: 20,
      columnWidth: 2,
      columnDepth: 2,
      columnGap: 1.5,
      front: 8,
      back: 8,
      left: 6,
      right: 6,
    },
    products: [
      {
        ...product(),
        name: "Product A",
        height: 60,
        demand: 1200,
        levels: 0,
        mode: "double",
      },
      { ...product(), name: "Product B", height: 80, demand: 800, levels: 0 },
    ],
    shifts: [shift(0), shift(1)],
    days: 5.5,
    truckCapacity: 26,
    truck: "single",
    system: systems[0],
  };
}
/** A first or last bay under this (ft) is a column line that stands off the wall: the wall itself has none. */
const OFF_WALL = 3;
const near = (a: number, b: number, by: number) => Math.abs(a - b) <= by;

/** Bays read or typed, made to fill a side of the building. What is missing, up to 6 ft, is between the walls and the
 *  first and last columns. Undefined when they are not the bays of this side. */
export function fitBays(bays: number[], size: number): { bays: number[]; usual: number } | undefined {
  if (!bays.length || bays.length > 200 || bays.some((n) => !(n >= 0.5))) return undefined;
  const sum = bays.reduce((n, x) => n + x, 0),
    left = size - sum,
    exact = (n: number) => Math.round(n * 1e4) / 1e4;
  if (left > 6 || left < -0.01 * size) return undefined;
  const filled = (left > 1 ? [left / 2, ...bays, left / 2] : bays.map((n) => (n * size) / sum)).map(exact);
  const times = (n: number) => filled.filter((x) => near(x, n, 0.05)).length,
    usual = filled.reduce((best, n) => (times(n) > times(best) || (times(n) === times(best) && n > best) ? n : best));
  return usual >= 10 ? { bays: filled, usual } : undefined;
}

/** Bays as people write them: "57 + 6 × 42.17". */
export function sayBays(bays: number[]) {
  const groups: { bay: number; times: number }[] = [];
  for (const n of bays) {
    const last = groups[groups.length - 1];
    if (last && near(last.bay, n, 0.02)) last.times++;
    else groups.push({ bay: n, times: 1 });
  }
  return groups.map((g) => `${g.times > 1 ? `${g.times} × ` : ""}${Math.round(g.bay * 100) / 100}`).join(" + ");
}
/** The same, read back; undefined when it is something else. */
export function readBays(text: string): number[] | undefined {
  const parts = text.split(/[+,;]/).map((t) => /^\s*(?:(\d{1,3})\s*[x×*]\s*)?(\d+(?:\.\d+)?)\s*(?:ft|')?\s*$/i.exec(t));
  if (parts.some((m) => !m)) return undefined;
  return parts.flatMap((m) => Array.from({ length: Number(m![1] ?? 1) }, () => Number(m![2])));
}

/** Where the column lines of a side are (ft from its first wall). */
function columnLines(size: number, spacing: number, bays?: number[]) {
  if (bays?.length && near(bays.reduce((n, x) => n + x, 0), size, 0.05) && bays.some((n) => near(n, spacing, 1e-3))) {
    const lines = [0];
    for (const n of bays) lines.push(lines[lines.length - 1] + n);
    lines[lines.length - 1] = size;
    return { lines: lines.slice(bays[0] < OFF_WALL ? 1 : 0, bays[bays.length - 1] < OFF_WALL ? -1 : undefined), spacing, uneven: true };
  }
  const count = Math.floor(size / spacing);
  return { lines: Array.from({ length: count + 1 }, (_, i) => (i * size) / count), spacing: size / count, uneven: false };
}

export function buildingResult(b: Building) {
  const x = columnLines(b.length, b.spacingX, b.gridX),
    y = columnLines(b.width, b.spacingY, b.gridY),
    inside = (lines: number[], size: number) => lines.filter((n) => n > 1e-6 && n < size - 1e-6).length;
  return {
    area: b.length * b.width,
    volume: b.length * b.width * b.height,
    baysX: x.lines.length - 1,
    baysY: y.lines.length - 1,
    spacingX: x.spacing,
    spacingY: y.spacing,
    /** The bays are not all equal: the spacing is the one that repeats. */
    unevenX: x.uneven,
    unevenY: y.uneven,
    /** The column lines: distances from the front wall, and from the left wall. */
    linesX: x.lines,
    linesY: y.lines,
    columns: x.lines.flatMap((z) => y.lines.map((at) => ({ x: at, z }))),
    interior: inside(x.lines, b.length) * inside(y.lines, b.width),
    usableLength: b.length - b.front - b.back,
    usableWidth: b.width - b.left - b.right,
  };
}
export function activity(s: Study) {
  const hours = s.shifts.reduce((n, x) => n + x.hours, 0),
    inbound = s.shifts.reduce((n, x) => n + x.inbound * x.hours, 0),
    outbound = s.shifts.reduce((n, x) => n + x.outbound * x.hours, 0),
    peak = Math.max(0, ...s.shifts.flatMap((x) => [x.inbound, x.outbound]));
  return {
    hours,
    weeklyHours: hours * s.days,
    inbound,
    outbound,
    peak,
    trucks: Math.ceil(inbound / s.truckCapacity),
    operators: s.shifts.reduce((n, x) => n + x.operators, 0),
    maxOperators: Math.max(0, ...s.shifts.map((x) => x.operators)),
  };
}
export function fleet(peak: number, t: (typeof trucks)[number]) {
  const rate = Math.round(3600 / t.cycle),
    count = Math.ceil(peak / rate);
  return {
    rate,
    count,
    utilization: count ? (peak / (rate * count)) * 100 : null,
  };
}
export type Bay = {
  x: number;
  z: number;
  width: number;
  depth: number;
  levels: number;
  positions: number;
  allocated: number;
  productId: string;
  row: number;
  palletsDeep: number;
  palletsAcross: number;
  cellDepth: number;
  transferGap: number;
  incline: number;
  crosswise?: boolean;
  /** The bay belongs to a turned row. In `layout` its x, z, width and depth are its place on the floor; the rack itself is
   *  drawn in its own frame (beams along z, depth across x) with `canonicalBay`, turned a quarter round about that place. */
  turned?: boolean;
  /** The first level that stores: those below are left free (no floor pallets, or a tunnel). */
  from?: number;
  /** A tunnel crosses this bay: the height asked for the passage. */
  passage?: number;
  /** The room left free under the frame at each end of the bay (feet): its posts start above it. */
  feet?: [number, number];
  /** The levels of a bay that were set one by one, bottom up. */
  shelves?: { y: number; productId: string; deck?: Deck; /** Per pallet position along the beam: a product id, or "" for none. */ cells?: string[] }[];
};
/** Every level of a bay, bottom up: the height of its beam, what it holds and what it stands on. */
export function bayShelves(bay: Bay, products: Product[], system: string): NonNullable<Bay["shelves"]> {
  if (bay.shelves) return bay.shelves;
  const p = products.find((x) => x.id === bay.productId) ?? products[0],
    pitch = levelPitch(p, system);
  return Array.from({ length: bay.levels }, (_, level) => ({ y: level * pitch, productId: p.id }));
}
export function bayHeight(bay: Bay, products: Product[], system: string) {
  const top = bayShelves(bay, products, system).at(-1);
  return top ? top.y + levelPitch(products.find((x) => x.id === top.productId) ?? products[0], system) : 0;
}
/** A deck lies on the beams of open racking; the other systems have their own rails, rollers or carts. */
export const decked = (system: string) => system === "Single Selective" || system === "Double Deep";
export function levelPitch(p: Product, system: string) {
  const rules = storageRules[system];
  return (
    (p.height + 12) / 12 +
    (Math.max(p.length, p.palletLength) / 12 + 0.5) *
      Math.max(0, (rules?.palletsDeep ?? 1) - 1) *
      (rules?.incline ?? 0)
  );
}
/** The most levels a product can have here, and what stops it there. */
export function levelLimit(s: Study, productId: string) {
  const p = s.products.find((x) => x.id === productId) ?? s.products[0],
    rules = storageRules[s.system],
    truck = trucks.find((x) => x.id === s.truck)!,
    pitch = levelPitch(p, s.system),
    rise = s.system === "Single Selective" ? 0 : (rules.palletsDeep - 1) * (Math.max(p.length, p.palletLength) / 12 + 0.5) * (rules.incline ?? 0),
    height = Math.max(0, Math.floor((s.building.height - 2) / pitch)),
    reach = rules.mechanism.startsWith("shuttle") ? Infinity : Math.max(0, Math.floor((truck.lift / 12 - rise) / pitch + 1e-9) + 1);
  const max = Math.min(height, reach);
  return {
    max,
    pitch,
    product: p.name,
    /** What stands in the way of one level more: the building, the truck or both. */
    height: height > max ? undefined : { now: s.building.height, needed: Math.ceil((max + 1) * pitch + 2 - 1e-9) },
    truck: reach > max ? undefined : { name: truck.name, now: truck.lift / 12, needed: Math.ceil(max * pitch + rise - 1e-9) },
  };
}
/** The levels used: the requested ones, or in automatic mode (0) as many as fit under the clear
 * height and within the truck's lift reach (`rise` is the extra height of an inclined lane). A request
 * above what fits is capped to the height; the truck check then warns, as before. */
export function fitLevels(
  p: Product,
  possible: number,
  system: string,
  lift: number,
  rise: number,
) {
  if (p.levels > 0) return Math.min(p.levels, possible);
  const pitch = levelPitch(p, system),
    reach = Number.isFinite(lift)
      ? Math.max(0, Math.floor((lift / 12 - rise) / pitch) + 1)
      : possible;
  return Math.min(possible, reach);
}
/** The pallet of a level nearest to a point of the floor. */
export function nearestCell(bay: Bay, x: number, z: number) {
  const cells = palletCells(bay);
  const far = (i: number) => Math.hypot(cells[i].x - x, cells[i].z - z);
  return cells.reduce((best, _, i) => (far(i) < far(best) ? i : best), 0);
}
export function palletCells(bay: Bay) {
  const cells: { x: number; z: number; rise: number }[] = [];
  for (let across = 0; across < bay.palletsAcross; across++)
    for (let deep = 0; deep < bay.palletsDeep; deep++)
      cells.push({
        x:
          bay.x +
          (deep + 0.5) * bay.cellDepth +
          (bay.transferGap && deep >= bay.palletsDeep / 2
            ? bay.transferGap
            : 0),
        z: bay.z + ((across + 0.5) * bay.depth) / bay.palletsAcross,
        rise: (bay.palletsDeep - 1 - deep) * bay.cellDepth * bay.incline,
      });
  return cells;
}
export function rackBlocks(bay: Bay) {
  return bay.transferGap
    ? [
        { x: bay.x, width: (bay.cellDepth * bay.palletsDeep) / 2 },
        {
          x: bay.x + (bay.cellDepth * bay.palletsDeep) / 2 + bay.transferGap,
          width: (bay.cellDepth * bay.palletsDeep) / 2,
        },
      ]
    : [{ x: bay.x, width: bay.width }];
}
/** The storage levels this product can have here, floor included. */
function possibleLevels(s: Study, p: Product) {
  if (s.system === "Single Selective" && p.rack)
    return rackShelves(p, s.building.height, trucks.find((t) => t.id === s.truck)!.lift).length;
  return Math.max(0, Math.floor((s.building.height - 2) / levelPitch(p, s.system)));
}

/** The levels of a linked rack that fit here (the floor counts as one), bottom up. */
export function rackShelves(p: Product, height: number, lift: number) {
  const rack = p.rack!;
  const beams = rack.heights.filter((top) => top <= lift && (top + p.height) / 12 <= height - ROOF + 1e-9);
  return [0, ...beams].map((top) => ({ y: top / 12, productId: p.id }));
}

export function autoLayout(s: Study) {
  const b = s.building,
    building = buildingResult(b),
    t = truckOf(s),
    bays: Bay[] = [],
    warnings: string[] = [],
    rules = storageRules[s.system],
    accessAisles: {
      x: number;
      z: number;
      width: number;
      depth: number;
      row: number;
      side: string;
    }[] = [];
  const allocations = s.products.map((p) => ({
    id: p.id,
    name: p.name,
    demand: p.demand,
    allocated: 0,
    possible: possibleLevels(s, p),
    levels: 0,
    blocked: 0,
    short: 0,
  }));
  if (building.usableLength <= 0 || building.usableWidth <= 0)
    warnings.push("Wall clearances leave no usable floor.");
  if (!rules || !rules.trucks.includes(s.truck))
    return {
      bays,
      allocations,
      capacity: 0,
      allocated: 0,
      demand: s.products.reduce((n, p) => n + p.demand, 0),
      deficit: s.products.reduce((n, p) => n + p.demand, 0),
      rows: 0,
      aisles: 0,
      aisleArea: 0,
      transferArea: 0,
      accessAisles,
      blocked: 0,
      warnings: [
        ...warnings,
        !rules
          ? "Unknown storage system. No capacity has been calculated."
          : `${s.system}: this concept requires ${rules.trucks.map((id) => trucks.find((t) => t.id === id)!.name).join(" or ")}. Select a compatible truck to generate a layout.`,
      ],
    };
  let cursor = b.left,
    row = 0,
    aisleArea = 0,
    aisles = 0;
  const onColumn = collider(b),
    collides = (x: number, z: number, width: number, depth: number) => zoneEnd(s, x, z, width, depth, t.aisle) !== undefined || onColumn(x, z, width, depth);
  if (s.system === "Single Selective") {
    const specs = s.products.map(selectiveBay),
      faceDepth = Math.max(...specs.map((x) => x.depth)) / 12,
      // loads stick out of the frames: the aisle is measured between loads, the rows back to back keep a flue
      overhang = Math.max(...specs.map((x) => x.overhang)) / 12,
      flue = Math.max(...specs.map((x) => x.flue)) / 12;
    const plans = s.products.map((p, index) => {
      const a = allocations[index],
        shelves = p.rack ? rackShelves(p, b.height, t.lift) : undefined,
        levels = shelves ? Math.min(shelves.length, p.levels || shelves.length) : fitLevels(p, a.possible, s.system, t.lift, 0),
        stored = shelves ? levels - (p.rack!.floor ? 0 : 1) : levels,
        lengthOf = (n: number) => specs[index].pitch(n) / 12 - GAP,
        wide = p.rack?.pallets;
      a.levels = levels;
      if (p.rack && levels - 1 < p.rack.heights.length && !p.levels)
        warnings.push(`${p.name}: ${p.rack.heights.length + 1 - levels} level(s) of ${p.rack.name} do not fit under this height or truck reach.`);
      if (p.levels > a.possible)
        warnings.push(
          `${p.name}: ${p.levels} levels requested, ${a.possible} possible under the candidate height rule.`,
        );
      const eligible =
        stored > 0 && (!!shelves || (levels - 1) * levelPitch(p, s.system) * 12 <= t.lift);
      if (!eligible)
        warnings.push(
          `${p.name}: insufficient clear height or truck lift reach. No positions allocated.`,
        );
      return {
        p,
        a,
        levels,
        shelves: shelves?.slice(0, levels),
        stored,
        lengthOf,
        wide,
        remaining: eligible ? p.demand : 0,
      };
    });
    const empty = new Map<string, number[]>();
    // Back-to-back faces share service aisles; keep a full aisle before the first pair.
    let moduleStart = b.left + t.aisle + overhang,
      firstAisle = true;
    while (
      moduleStart + 2 * faceDepth + flue + overhang + t.aisle <= b.width - b.right + 1e-8 &&
      plans.some((p) => p.remaining > 0) &&
      bays.length < 25000
    ) {
      const aisleStart = moduleStart + 2 * faceDepth + flue + overhang,
        margin = b.columnWidth / 2 + b.columnGap + 0.35;
      const columnLine = building.columns.find(
        (c) =>
          c.x > b.left &&
          c.x < b.width - b.right &&
          c.x > aisleStart - margin &&
          c.x < aisleStart + t.aisle + margin,
      );
      if (columnLine) {
        moduleStart = Math.max(
          moduleStart + 0.15,
          columnLine.x + margin + 0.15 - 2 * faceDepth - flue - overhang,
        );
        continue;
      }
      if (firstAisle) {
        accessAisles.push({
          x: moduleStart - overhang - t.aisle,
          z: b.front,
          width: t.aisle,
          depth: Math.max(0, building.usableLength),
          row: row + 1,
          side: "service",
        });
        firstAisle = false;
      }
      for (let side = 0; side < 2; side++) {
        const waiting = plans
          .filter((p) => p.remaining > 0)
          .sort((a, b) => b.remaining - a.remaining);
        if (!waiting.length) break;
        row++;
        // A row one product cannot use (its bay does not fit between the columns) goes to the next one.
        for (const plan of waiting) {
          const { p, a, levels, stored, lengthOf, wide, shelves } = plan,
            from = p.rack && !p.rack.floor ? 1 : 0,
            x = moduleStart + side * (faceDepth + flue);
          let z = b.front,
            placed = 0;
          while (
            plan.remaining > 0 &&
            z + lengthOf(wide ?? 1) <= b.length - b.back + 1e-8 &&
            bays.length < 25000
          ) {
            // Past a zone, with an aisle left around it.
            const past = zoneEnd(s, x, z, faceDepth, lengthOf(wide ?? 1), t.aisle);
            if (past !== undefined) {
              z = past;
              continue;
            }
            const shortFirst =
                p.mode === "single" ||
                (p.mode === "auto" && plan.remaining <= stored),
              candidates =
                wide ? [wide] : p.mode === "single" ? [1] : shortFirst ? [1, 2] : [2, 1];
            const count = candidates.find((n) => {
              const length = lengthOf(n);
              return (
                z + length <= b.length - b.back + 1e-8 &&
                !collides(x, z, faceDepth, length)
              );
            });
            if (!count) {
              a.blocked++;
              const nextColumn = building.columns
                .filter((c) => c.z > z)
                .reduce<{ z: number } | undefined>(
                  (next, c) => (!next || c.z < next.z ? c : next),
                  undefined,
                );
              if (!nextColumn) break;
              z = Math.max(
                z + 0.5,
                nextColumn.z + b.columnDepth / 2 + b.columnGap + 0.35,
              );
              continue;
            }
            const depth = lengthOf(count),
              positions = count * stored,
              allocated = Math.min(plan.remaining, positions);
            if (count === 1 && !wide && p.mode !== "single") a.short++;
            bays.push({
              x,
              z,
              width: faceDepth,
              depth,
              levels,
              positions,
              allocated,
              productId: p.id,
              row,
              palletsDeep: 1,
              palletsAcross: count,
              cellDepth: faceDepth,
              transferGap: 0,
              incline: 0,
              ...(shelves ? { shelves } : {}),
              ...(from ? { from } : {}),
            });
            a.allocated += allocated;
            plan.remaining -= allocated;
            placed++;
            z += depth + GAP;
          }
          if (placed) break;
          empty.set(p.name, [...(empty.get(p.name) ?? []), row]);
        }
      }
      accessAisles.push({
        x: aisleStart,
        z: b.front,
        width: t.aisle,
        depth: Math.max(0, building.usableLength),
        row,
        side: "service",
      });
      moduleStart = aisleStart + t.aisle + overhang;
    }
    // One line per product: dozens of identical row messages hide the others.
    for (const [name, rows] of empty)
      warnings.push(
        `${name}: ${rows.length === 1 ? `row ${rows[0]}` : `${rows.length} rows`} blocked by columns or bay dimensions.`,
      );
    for (const a of allocations)
      if (a.demand > a.allocated)
        warnings.push(
          `${a.name}: ${(a.demand - a.allocated).toLocaleString("en-CA")} positions missing.`,
        );
    aisles = accessAisles.length;
    aisleArea = accessAisles.reduce((n, a) => n + a.width * a.depth, 0);
  } else {
    const pairs = !!s.paired && rules.accessSides === 1,
      flue = 0.5;
    let second = false;
    if (pairs) cursor += t.aisle;
    for (const [index, p] of s.products.entries()) {
      const a = allocations[index],
        cellDepth = Math.max(p.length, p.palletLength) / 12 + 0.5,
        levels = fitLevels(
          p,
          a.possible,
          s.system,
          rules.mechanism.startsWith("shuttle") ? Infinity : t.lift,
          (rules.palletsDeep - 1) * cellDepth * (rules.incline ?? 0),
        ),
        transferGap = rules.crossTransfer ? Math.max(4, cellDepth) : 0,
        depth = cellDepth * rules.palletsDeep + transferGap,
        pitch = (Math.max(p.width, p.palletWidth) + 6) / 12;
      a.levels = levels;
      if (p.levels > a.possible)
        warnings.push(
          `${p.name}: ${p.levels} levels requested, ${a.possible} possible under the candidate height rule.`,
        );
      if (
        levels &&
        !rules.mechanism.startsWith("shuttle") &&
        ((levels - 1) * levelPitch(p, s.system) +
          (rules.palletsDeep - 1) * cellDepth * (rules.incline ?? 0)) *
          12 >
          t.lift
      ) {
        warnings.push(
          `${p.name}: selected truck cannot reach the top level. No positions allocated.`,
        );
        continue;
      }
      if (!levels) {
        warnings.push(`${p.name}: insufficient clear height.`);
        continue;
      }
      let remaining = p.demand;
      while (
        remaining > 0 &&
        bays.length < 25000 &&
        cursor + depth * (pairs && !second ? 2 : 1) + t.aisle * rules.accessSides <= b.width - b.right + 1e-8
      ) {
        if (pairs) {
          const before = second ? depth : 2 * depth + flue,
            margin = b.columnWidth / 2 + b.columnGap,
            column = building.columns.find((c) => c.x > b.left && c.x < b.width - b.right && c.x > cursor + before - margin && c.x < cursor + before + t.aisle + margin);
          if (column) {
            cursor = Math.max(cursor + 0.15, column.x + margin + 0.05 - before);
            continue;
          }
          if (!row) {
            accessAisles.push({ x: cursor - t.aisle, z: b.front, width: t.aisle, depth: Math.max(0, building.usableLength), row: 1, side: "service" });
            aisles++;
            aisleArea += t.aisle * Math.max(0, building.usableLength);
          }
        }
        if (rules.accessSides === 2) {
          accessAisles.push({
            x: cursor,
            z: b.front,
            width: t.aisle,
            depth: Math.max(0, building.usableLength),
            row: row + 1,
            side: "loading",
          });
          cursor += t.aisle;
          aisles++;
          aisleArea += t.aisle * Math.max(0, building.usableLength);
        }
        row++;
        let placed = 0;
        for (
          let z = b.front;
          z + pitch <= b.length - b.back + 1e-8 && bays.length < 25000;
        ) {
          const past = zoneEnd(s, cursor, z, depth, pitch, t.aisle);
          if (past !== undefined) {
            z = past;
            continue;
          }
          const desired = rules.singleChannel || p.mode === "single" ? 1 : 2;
          let count = desired;
          const fits = (n: number) =>
            z + n * pitch <= b.length - b.back + 1e-8 &&
            !collides(cursor, z, depth, n * pitch);
          if (
            !fits(count) &&
            !rules.singleChannel &&
            p.mode === "auto" &&
            fits(1)
          ) {
            count = 1;
            a.short++;
          }
          if (!fits(count)) {
            a.blocked++;
            z += pitch;
            continue;
          }
          const positions = count * levels * rules.palletsDeep,
            allocated = Math.max(0, Math.min(remaining, positions));
          bays.push({
            x: cursor,
            z,
            width: depth,
            depth: count * pitch,
            levels,
            positions,
            allocated,
            productId: p.id,
            row,
            palletsDeep: rules.palletsDeep,
            palletsAcross: count,
            cellDepth,
            transferGap,
            incline: rules.incline ?? 0,
          });
          placed++;
          remaining -= allocated;
          a.allocated += allocated;
          z += count * pitch;
        }
        if (pairs && !second) {
          second = true;
          cursor += depth + flue;
        } else {
          second = false;
          accessAisles.push({
            x: cursor + depth,
            z: b.front,
            width: t.aisle,
            depth: Math.max(0, building.usableLength),
            row,
            side: rules.accessSides === 2 ? "unloading" : "service",
          });
          cursor += depth + t.aisle;
          aisles++;
          aisleArea += t.aisle * Math.max(0, building.usableLength);
        }
        if (!placed)
          warnings.push(
            `${p.name}: row ${row} blocked by columns or bay dimensions.`,
          );
      }
      if (remaining)
        warnings.push(
          `${p.name}: ${remaining.toLocaleString("en-CA")} positions missing.`,
        );
    }
  }
  const capacity = bays.reduce((n, x) => n + x.positions, 0),
    allocated = bays.reduce((n, x) => n + x.allocated, 0),
    demand = s.products.reduce((n, p) => n + p.demand, 0);
  // shortcut: interactive study capped at 25,000 bays, use a background solver for larger projects.
  if (bays.length >= 25000)
    warnings.push(
      "Interactive limit of 25,000 bays reached. Results cover generated bays only; use an engineering study for a larger layout.",
    );
  return {
    bays,
    allocations,
    capacity,
    allocated,
    demand,
    deficit: demand - allocated,
    rows: row,
    aisles,
    aisleArea,
    transferArea: bays.reduce((n, bay) => n + bay.transferGap * bay.depth, 0),
    accessAisles,
    blocked: allocations.reduce((n, x) => n + x.blocked, 0),
    warnings,
  };
}
export function clientReport(s: Study, name: string) {
  return {
    workspace: name,
    date: new Date().toISOString(),
    rules: RULES,
    units: { building: "ft", products: "in", load: "lb" },
    configuration: {
      version: s.version,
      building: {
        length: s.building.length,
        width: s.building.width,
        height: s.building.height,
        spacingX: s.building.spacingX,
        spacingY: s.building.spacingY,
        ...(s.building.gridX ? { gridX: s.building.gridX } : {}),
        ...(s.building.gridY ? { gridY: s.building.gridY } : {}),
        columnWidth: s.building.columnWidth,
        columnDepth: s.building.columnDepth,
        columnGap: s.building.columnGap,
        front: s.building.front,
        back: s.building.back,
        left: s.building.left,
        right: s.building.right,
      },
      products: s.products.map((p) => ({
        id: p.id,
        name: p.name,
        width: p.width,
        length: p.length,
        height: p.height,
        demand: p.demand,
        levels: p.levels,
        mode: p.mode,
        pallet: p.pallet,
        palletWidth: p.palletWidth,
        palletLength: p.palletLength,
      })),
      shifts: s.shifts.map((p) => ({
        id: p.id,
        name: p.name,
        inbound: p.inbound,
        outbound: p.outbound,
        hours: p.hours,
        operators: p.operators,
      })),
      days: s.days,
      truckCapacity: s.truckCapacity,
      truck: s.truck,
      system: s.system,
    },
    building: buildingResult(s.building),
    activity: activity(s),
    handling: fleet(
      activity(s).peak,
      trucks.find((t) => t.id === s.truck)!,
    ),
    storage: layout(s),
    storageRules: storageRules[s.system],
    handlingScope: storageRules[s.system]?.mechanism.startsWith("shuttle")
      ? "Ground-level feeding forklifts only; shuttle and lift sizing is not calculated."
      : "Rack handling forklifts under catalogue cycle assumptions.",
    assumptions: [
      "Concept only; engineering approval required.",
      "Candidate height rule: floor((height_ft - 2) / level_pitch_ft). Level pitch includes charge height + 12 in and the selected system track rise.",
      "Single Selective uses back-to-back faces, shared service aisles and short-bay fallback around columns. Other storage concepts retain their explicit depth allowances and access rules.",
      "Peak is the maximum of inbound and outbound rates, not their sum.",
      "Loads, fire routes, doors and sprinkler rules are not checked.",
      ...(storageRules[s.system]?.assumptions ?? []),
    ],
  };
}

/** What a hand-placed layout is tied to: when the building, the system or the truck changes, the rows are drawn again.
 *  Products can be edited without losing the rows: a row that no longer fits is marked, not erased. */
export const rowsKey = (s: Study) => JSON.stringify([s.building, s.system, s.truck, ...(s.zones?.length || s.aisle ? [s.zones ?? [], s.aisle ?? 0] : []), ...(s.paired ? ["paired"] : [])]);

/** Does a rectangle (x across, z along, feet) hit a column or its clearance? */
export function collider(b: Building) {
  const { linesX, linesY } = buildingResult(b),
    hx = b.columnWidth / 2 + b.columnGap,
    hz = b.columnDepth / 2 + b.columnGap;
  return (x: number, z: number, width: number, depth: number) =>
    linesY.some((cx) => x < cx + hx && x + width > cx - hx) && linesX.some((cz) => z < cz + hz && z + depth > cz - hz);
}

/** The footprint a row of this product takes across the building, and the length of its smallest bay. */
export function rowSpec(s: Study, productId: string) {
  const p = s.products.find((x) => x.id === productId) ?? s.products[0],
    rules = storageRules[s.system];
  if (!p || !rules) return { width: 4, unit: 4, overhang: 0, lengthOf: (n: number) => n * 4 };
  if (s.system === "Single Selective") {
    const lengthOf = (n: number) => selectiveBay(p).pitch(n) / 12 - GAP;
    return {
      width: Math.max(...s.products.map((x) => selectiveBay(x).depth)) / 12,
      unit: lengthOf(p.rack?.pallets ?? 1),
      overhang: Math.max(...s.products.map((x) => selectiveBay(x).overhang)) / 12,
      lengthOf,
    };
  }
  const cell = Math.max(p.length, p.palletLength) / 12 + 0.5;
  return {
    width: cell * rules.palletsDeep + (rules.crossTransfer ? Math.max(4, cell) : 0),
    unit: (Math.max(p.width, p.palletWidth) + 6) / 12,
    overhang: 0,
    lengthOf: (n: number) => (n * (Math.max(p.width, p.palletWidth) + 6)) / 12,
  };
}

/** Rows that overlap another row or leave the usable floor, by row id. */
export function rowConflicts(s: Study) {
  const b = s.building,
    out = new Map<string, string>(),
    rows = s.rows ?? [];
  rows.forEach((r, i) => {
    const a = rowBox(r, rowSpec(s, r.productId).width);
    if (a.x0 < b.left - 1e-6 || a.x1 > b.width - b.right + 1e-6 || a.z0 < b.front - 1e-6 || a.z1 > b.length - b.back + 1e-6)
      out.set(r.id, `${rowName(rows, i)} is outside the usable floor.`);
    rows.forEach((o, j) => {
      if (j <= i) return;
      const c = rowBox(o, rowSpec(s, o.productId).width);
      if (a.x0 < c.x1 - 1e-6 && a.x1 > c.x0 + 1e-6 && a.z0 < c.z1 - 1e-6 && a.z1 > c.z0 + 1e-6) {
        out.set(r.id, `${rowName(rows, i)} overlaps ${rowName(rows, j)}.`);
        out.set(o.id, `${rowName(rows, j)} overlaps ${rowName(rows, i)}.`);
      }
    });
  });
  return out;
}

const gapAhead = (row: RackRow, z: number, len: number) => (row.gaps ?? []).some((g) => z < g.z1 - 1e-6 && z + len > g.z0 + 1e-6);

/** The racks of a layout placed by hand: the same bays, levels and rules as the generated layout, on the rows as drawn. */
function manualLayout(s: Study): ReturnType<typeof autoLayout> {
  const b = s.building,
    t = truckOf(s),
    rules = storageRules[s.system],
    rows = s.rows ?? [],
    selective = s.system === "Single Selective",
    columns = collider(b),
    // A zone empties the racking as a tunnel without a height does.
    tunnels = [
      ...(s.tunnels ?? []).filter((t) => !t.clear).map(tunnelRect),
      ...(s.zones ?? []).map((a) => ({ x0: a.x, x1: a.x + a.width, z0: a.z, z1: a.z + a.length })),
    ],
    passages = (s.tunnels ?? []).filter((t) => !!t.clear).map((t) => ({ ...tunnelRect(t), clear: t.clear! })),
    bays: Bay[] = [],
    warnings: string[] = [],
    accessAisles: { x: number; z: number; width: number; depth: number; row: number; side: string }[] = [];
  const allocations = s.products.map((p) => ({
    id: p.id,
    name: p.name,
    demand: p.demand,
    allocated: 0,
    possible: possibleLevels(s, p),
    levels: 0,
    blocked: 0,
    short: 0,
  }));
  /** A bay on this ground is blocked by a column, or by a tunnel; a row's own gaps are checked apart. */
  const collides = (x: number, z: number, w: number, len: number, turned?: boolean) => {
    const r = floorRect(turned, x, z, w, len);
    return columns(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0) || tunnels.some((t) => r.x0 < t.x1 - 1e-6 && r.x1 > t.x0 + 1e-6 && r.z0 < t.z1 - 1e-6 && r.z1 > t.z0 + 1e-6);
  };
  const remaining = new Map<string, number>();
  s.products.forEach((p, i) => {
    const a = allocations[i],
      cell = Math.max(p.length, p.palletLength) / 12 + 0.5,
      rise = selective ? 0 : (rules.palletsDeep - 1) * cell * (rules.incline ?? 0),
      shuttle = rules.mechanism.startsWith("shuttle");
    const linked = selective && !!p.rack;
    a.levels = linked ? Math.min(a.possible, p.levels || a.possible) : fitLevels(p, a.possible, s.system, shuttle ? Infinity : t.lift, rise);
    const reachable = a.levels > 0 && (linked || shuttle || ((a.levels - 1) * levelPitch(p, s.system) + rise) * 12 <= t.lift);
    if (!reachable) warnings.push(`${p.name}: insufficient clear height or truck lift reach. No positions allocated.`);
    remaining.set(p.id, reachable ? p.demand : 0);
  });
  rows.forEach((row, index) => {
    const pi = s.products.findIndex((p) => p.id === row.productId);
    if (pi < 0) return;
    const p = s.products[pi],
      a = allocations[pi],
      spec = rowSpec(s, p.id),
      end = Math.min(row.z1, row.turned ? b.width - b.right : b.length - b.back),
      cell = Math.max(p.length, p.palletLength) / 12 + 0.5,
      lengthOf = rowSpec(s, p.id).lengthOf,
      transferGap = !selective && rules.crossTransfer ? Math.max(4, cell) : 0;
    // The levels asked for a row or a bay, never above the clear height or the truck's reach.
    const levelsFor = (asked?: number) => {
      if (!asked || !a.levels) return a.levels;
      const rise = selective ? 0 : (rules.palletsDeep - 1) * cell * (rules.incline ?? 0),
        reach = rules.mechanism.startsWith("shuttle") ? Infinity : Math.floor((t.lift / 12 - rise) / levelPitch(p, s.system) + 1e-9) + 1,
        got = Math.max(1, Math.min(asked, a.possible, reach));
      if (asked > got) warnings.push(`Row ${index + 1}: ${asked} levels asked, ${got} possible with this height and truck.`);
      return got;
    };
    const rowLevels = levelsFor(row.levels);
    let z = row.z0;
    while (z + spec.unit <= end + 1e-8 && bays.length < 25000) {
      // A gap of the row, or a tunnel across it: go past it, it is not a blocked bay.
      const skip = Math.max(
        z,
        ...(row.gaps ?? []).filter((g) => z < g.z1 - 1e-6 && z + spec.unit > g.z0 + 1e-6).map((g) => g.z1),
        ...tunnels.filter((t) => { const r = floorRect(row.turned, row.x, z, spec.width, spec.unit); return r.x0 < t.x1 - 1e-6 && r.x1 > t.x0 + 1e-6 && r.z0 < t.z1 - 1e-6 && r.z1 > t.z0 + 1e-6; }).map((t) => (row.turned ? t.x1 : t.z1)),
      );
      if (skip > z) {
        z = skip;
        continue;
      }
      const own = row.edits?.find((e) => e.z >= z && e.z < z + spec.unit),
        wide = own?.bay ?? row.bay,
        levels = own?.levels ? levelsFor(own.levels) : rowLevels,
        floor = own?.floor ?? row.floor ?? (selective ? p.rack?.floor : undefined),
        stored = Math.max(0, levels - (floor === false ? 1 : 0));
      let count: number;
      if (selective) {
        const shortFirst = p.mode === "single" || (p.mode === "auto" && (remaining.get(p.id) ?? 0) <= stored),
          options = p.rack ? [p.rack.pallets] : wide ? [wide] : p.mode === "single" ? [1] : shortFirst ? [1, 2] : [2, 1];
        count = options.find((n) => {
          const length = lengthOf(n);
          return z + length <= end + 1e-8 && !collides(row.x, z, spec.width, length, row.turned) && !gapAhead(row, z, length);
        }) ?? 0;
      } else {
        const fits = (n: number) => z + n * spec.unit <= end + 1e-8 && !collides(row.x, z, spec.width, n * spec.unit, row.turned) && !gapAhead(row, z, n * spec.unit),
          desired = rules.singleChannel ? 1 : (wide ?? (p.mode === "single" ? 1 : 2));
        count = fits(desired) ? desired : !rules.singleChannel && !wide && p.mode === "auto" && fits(1) ? 1 : 0;
        if (count && count !== desired) a.short++;
      }
      if (!count) {
        a.blocked++;
        // Go round the column: past it, as the generated layout does.
        const along = (c: { x: number; z: number }) => (row.turned ? c.x : c.z),
          next = buildingResult(b).columns.filter((c) => along(c) > z).reduce<number | undefined>((m, c) => (m === undefined || along(c) < m ? along(c) : m), undefined);
        z = selective && next !== undefined ? Math.max(z + 0.5, next + (row.turned ? b.columnWidth : b.columnDepth) / 2 + b.columnGap + 0.35) : z + (selective ? 0.5 : spec.unit);
        continue;
      }
      const length = selective ? lengthOf(count) : count * spec.unit;
      // The lowest level that stores: above the floor when asked, and above a tunnel that crosses this bay.
      const here = floorRect(row.turned, row.x, z, spec.width, length),
        passage = Math.max(0, ...passages.filter((g) => here.x0 < g.x1 - 1e-6 && here.x1 > g.x0 + 1e-6 && here.z0 < g.z1 - 1e-6 && here.z1 > g.z0 + 1e-6).map((g) => g.clear)),
        from = Math.max(floor === false ? 1 : 0, Math.ceil(passage / levelPitch(p, s.system) - 1e-9));
      // Levels set one by one: each beam stands where it was put, never lower than the load under it.
      const each = selective ? count : count * rules.palletsDeep;
      let shelves: Bay["shelves"] = selective && p.rack ? rackShelves(p, b.height, t.lift).slice(0, levels) : undefined;
      if (own?.shelves) {
        shelves = [];
        let under = 0;
        for (let level = 0; level < levels; level++) {
          const set = own.shelves[level],
            product = s.products.find((x) => x.id === set?.productId) ?? p,
            cells = set?.cells && Array.from({ length: each }, (_, i) => set.cells![i] ?? product.id),
            // The tallest load of the level decides the room it takes.
            tall = Math.max(levelPitch(product, s.system), ...(cells ?? []).flatMap((id) => s.products.filter((x) => x.id === id).map((x) => levelPitch(x, s.system)))),
            y = level ? Math.max(under, set?.at ?? 0) : 0;
          if (y + tall > b.height - 2 + 1e-6) {
            warnings.push(`Row ${index + 1}: level ${level + 1} does not fit under the building height.`);
            break;
          }
          shelves.push({ y, productId: product.id, ...(set?.deck ? { deck: set.deck } : {}), ...(cells ? { cells } : {}) });
          under = y + tall;
        }
      }
      const high = shelves?.length ?? levels,
        first = shelves ? Math.max(floor === false ? 1 : 0, shelves.filter((x) => x.y < passage - 1e-9).length) : from;
      // A tunnel higher than the rack leaves no bay at all.
      if (first >= high && first > (floor === false ? 1 : 0)) {
        z += length + (selective ? GAP : 0);
        continue;
      }
      const // A position left empty on purpose is not counted.
        positions = each * (high - first) - (shelves ?? []).slice(first).reduce((n, x) => n + (x.cells?.filter((id) => !id).length ?? 0), 0) * 1;
      // Each level takes from the demand of the product it holds.
      let allocated = 0;
      for (let level = first; level < high; level++) {
        const held = shelves?.[level].cells ?? Array.from({ length: each }, () => shelves?.[level].productId ?? p.id);
        for (const id of held) {
          const its = allocations.find((x) => x.id === id);
          if (!its) continue;
          const taken = Math.max(0, Math.min(remaining.get(id) ?? 0, 1));
          remaining.set(id, (remaining.get(id) ?? 0) - taken);
          its.allocated += taken;
          allocated += taken;
        }
      }
      bays.push({
        x: row.x,
        z,
        width: spec.width,
        depth: length,
        ...(row.turned ? { turned: true } : {}),
        levels: high,
        ...(first ? { from: first } : {}),
        ...(passage ? { passage } : {}),
        ...(shelves ? { shelves } : {}),
        ...(() => {
          const free = [z, z + length].map((edge) => Math.max(0, ...(row.frames ?? []).filter((f) => Math.abs(f.z - edge) < 0.6).map((f) => f.clear)));
          return free[0] || free[1] ? { feet: [free[0], free[1]] as [number, number] } : {};
        })(),
        positions,
        allocated,
        productId: p.id,
        row: index + 1,
        palletsDeep: selective ? 1 : rules.palletsDeep,
        palletsAcross: count,
        cellDepth: selective ? spec.width : cell,
        transferGap,
        incline: selective ? 0 : (rules.incline ?? 0),
      });
      z += length + (selective ? GAP : 0);
    }
  });
  // An access aisle runs along the side of a row that no other row blocks.
  const widthOf = (r: RackRow) => rowSpec(s, r.productId).width,
    hits = (x: number, r: RackRow, o: RackRow) => {
      const a = floorRect(r.turned, x, r.z0, t.aisle, r.z1 - r.z0), c = rowBox(o, widthOf(o));
      return a.x0 < c.x1 && a.x1 > c.x0 && a.z0 < c.z1 && a.z1 > c.z0;
    };
  const seen = new Set<string>();
  rows.forEach((row, i) => {
    const sides = rules.accessSides === 2 ? [row.x - t.aisle, row.x + widthOf(row)] : [row.x + widthOf(row), row.x - t.aisle];
    const free = sides.filter((x) => !rows.some((o) => o !== row && hits(x, row, o)));
    for (const x of rules.accessSides === 2 ? free : free.slice(0, 1)) {
      const key = [x, row.z0, row.z1, row.turned ? 1 : 0].map((n) => Number(n).toFixed(2)).join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      const at = floorRect(row.turned, x, row.z0, t.aisle, row.z1 - row.z0);
      accessAisles.push({ x: at.x0, z: at.z0, width: at.x1 - at.x0, depth: at.z1 - at.z0, row: i + 1, side: rules.accessSides === 2 ? (x < row.x ? "loading" : "unloading") : "service" });
    }
  });
  for (const text of rowConflicts(s).values()) warnings.push(text);
  for (const a of allocations)
    if (a.demand > a.allocated) warnings.push(`${a.name}: ${(a.demand - a.allocated).toLocaleString("en-CA")} positions missing.`);
  const capacity = bays.reduce((n, x) => n + x.positions, 0),
    allocated = bays.reduce((n, x) => n + x.allocated, 0),
    demand = s.products.reduce((n, p) => n + p.demand, 0);
  return {
    bays,
    allocations,
    capacity,
    allocated,
    demand,
    deficit: demand - allocated,
    rows: rows.length,
    aisles: accessAisles.length,
    aisleArea: accessAisles.reduce((n, a) => n + a.width * a.depth, 0),
    transferArea: bays.reduce((n, bay) => n + bay.transferGap * bay.depth, 0),
    accessAisles,
    blocked: allocations.reduce((n, x) => n + x.blocked, 0),
    warnings,
  };
}

/** The layout of a study: the rows placed by hand when they are still current, otherwise the generated one. */
export function layout(s: Study, own = false) {
  const rules = storageRules[s.system];
  const result = s.rows && s.rowsKey === rowsKey(s) && rules && rules.trucks.includes(s.truck) ? manualLayout(s) : autoLayout(s);
  result.warnings.push(...inputWarnings(s));
  // The bays of a turned row are placed on the floor, where a plan or a click finds them. With `own` they stay in the frame
  // of their row (x across, z along), where the rules that edit a row work.
  if (!own && result.bays.some((x) => x.turned)) return { ...result, bays: result.bays.map(floorBay) };
  return result;
}
/** A bay of a turned row, from its own frame to the floor: the two axes swap. */
export const floorBay = (bay: Bay): Bay => (bay.turned ? { ...bay, x: bay.z, z: bay.x, width: bay.depth, depth: bay.width, turned: true } : bay);
/** The same, back: the bay in the frame of its row. */
export const canonicalBay = floorBay;

/** What is wrong or still to confirm in the inputs, whatever the layout. */
export function inputWarnings(s: Study) {
  const truck = trucks.find((t) => t.id === s.truck)!,
    out: string[] = [];
  for (const p of s.products) {
    if (p.weight && p.weight > truck.load)
      out.push(`${p.name}: a loaded pallet of ${Math.round(p.weight).toLocaleString("en-CA")} lb is over the ${truck.load.toLocaleString("en-CA")} lb of the ${truck.name}.`);
    if (p.sourceSkuId && p.demand === 500) out.push(`${p.name}: 500 positions is the default quantity. Confirm it with the client.`);
    const rack = s.system === "Single Selective" ? p.rack : undefined;
    if (!rack) continue;
    const bay = selectiveBay(p).pitch(rack.pallets) / 12 - GAP,
      clear = s.building.spacingX - s.building.columnDepth - 2 * s.building.columnGap;
    if (bay > clear && buildingResult(s.building).columns.length)
      out.push(`${p.name}: a ${bay.toFixed(1)} ft bay of ${rack.name} does not fit between two columns (${Math.max(0, clear).toFixed(1)} ft clear), so rows on a column line stay empty. Use a shorter beam or wider column spacing.`);
    if (beamFor(p, rack.pallets) > rack.beam) out.push(`${p.name}: ${rack.pallets} pallets do not fit on the ${rack.beam} in beam of ${rack.name}.`);
    // the room of each level: from the floor or a beam to the next beam, less its 4 in face
    const tight = rack.heights.some((top, i) => (i > 0 || rack.floor) && top - (rack.heights[i - 1] ?? 0) - 4 < p.height);
    if (tight) out.push(`${p.name}: the load is taller than a level of ${rack.name}.`);
  }
  return out;
}
