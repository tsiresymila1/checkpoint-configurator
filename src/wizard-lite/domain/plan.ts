import { applyFindings, hundredth, turnSpace, turnsFor, type PlanFindings, type PlanSpace, type Side } from "../../warehouse-ai.ts";
import type { Zone, ZoneKind } from "../../warehouse-study.ts";
import type { PlanCheck } from "./plan-audit.ts";
import type { Saved } from "./types.ts";

type Box = NonNullable<PlanSpace["building"]>;
/** What the 2D plan and the 3D view draw of a page that was read, beside the building and its areas (ft, from the front left corner). */
export type PlanDrawing = {
  found: PlanFindings;
  chosen: number;
  /** The building these places are for: with another width they mean nothing. */
  width: number;
  doors: number[];
  driveIns: number[];
  /** What the second look at the page said, point by point. Absent: the drawing was not checked. */
  checks?: PlanCheck[];
  units: { name: string; sqft?: number; x: number; z: number; width: number; length: number }[];
};
/** The name of an area that is a corner cut out of the building. */
export const OUTSIDE = "Outside the building";
export const spacesOf = (found: PlanFindings): PlanSpace[] => [found, ...(found.others ?? [])];

/** The buildings of a page, with the number of their units. `index` is their place in the answer. */
export function buildingsOf(found: PlanFindings) {
  const all = spacesOf(found);
  return all.map((space, index) => ({ space, index })).filter(({ space }) => space.kind !== "unit")
    .map((b) => ({ ...b, units: b.space.building ? all.filter((u) => u.kind === "unit" && u.building && inside(u.building, b.space.building!)).length : 0 }));
}

/** What a project of another building starts from: the pallets and the operation of this one, without what belongs to its building. */
export function forAnother(s: Saved, name: string): Saved {
  const { rows: _r, rowsKey: _k, tunnels: _t, aisle: _a, ...study } = s.study, { plan: _p, siblings: _s, ...lite } = s.lite, { dockDoors: _d, ...operation } = lite.operation;
  return { ...s, name, costs: [], study: { ...study, zones: [] }, lite: { ...lite, operation, slab: {}, confirmed: { products: lite.confirmed.products } } };
}

const inside = (a: Box, b: Box) => a.x0 >= b.x0 - 8 && a.x1 <= b.x1 + 8 && a.y0 >= b.y0 - 8 && a.y1 <= b.y1 + 8;
const near = (a: number, b: number) => Math.abs(a - b) <= 8;

/** The bays of a building that are between the walls of one of its units. */
function cut(bays: number[], size: number, from: number, to: number): number[] {
  const sum = bays.reduce((n, x) => n + x, 0);
  let at = (size - sum) / 2;
  const lines = [at, ...bays.map((n) => (at += n))].filter((x) => x >= from - 3 && x <= to + 3);
  return lines.slice(1).map((x, i) => hundredth(x - lines[i]));
}

/** A space with what the page says once, on its building: a unit has the bays and the doors of its own part. */
export function complete(space: PlanSpace, all: PlanSpace[]): PlanSpace {
  const box = space.building, parent = box && all.find((s) => s !== space && s.kind === "building" && s.building && inside(box, s.building));
  if (!box || space.kind !== "unit" || !parent?.building) return space;
  const p = parent.building, share = (at: number, a: number, b: number, size: number) => ((at - a) / (b - a)) * size,
    along = { left: [p.x0, box.x0, box.y0, box.y1], right: [p.x1, box.x1, box.y0, box.y1], top: [p.y0, box.y0, box.x0, box.x1], bottom: [p.y1, box.y1, box.x0, box.x1] } as const;
  const docks = space.docks?.length ? space.docks : (parent.docks ?? []).flatMap((g) => {
    const [wall, own, from, to] = along[g.side];
    if (!near(wall, own)) return [];
    const pitch = (g.end - g.start) / g.doors, kept = Array.from({ length: g.doors }, (_, i) => i).filter((i) => { const at = g.start + (i + 0.5) * pitch; return at >= from && at <= to; });
    return kept.length ? [{ ...g, doors: kept.length, start: g.start + kept[0] * pitch, end: g.start + (kept[kept.length - 1] + 1) * pitch }] : [];
  });
  return {
    ...space, docks,
    clear_height_ft: space.clear_height_ft ?? parent.clear_height_ft,
    column_spacing_x_ft: space.column_spacing_x_ft ?? parent.column_spacing_x_ft,
    column_spacing_y_ft: space.column_spacing_y_ft ?? parent.column_spacing_y_ft,
    bays_x_ft: space.bays_x_ft?.length ? space.bays_x_ft : parent.width_ft ? cut(parent.bays_x_ft ?? [], parent.width_ft, share(box.x0, p.x0, p.x1, parent.width_ft), share(box.x1, p.x0, p.x1, parent.width_ft)) : [],
    bays_y_ft: space.bays_y_ft?.length ? space.bays_y_ft : parent.length_ft ? cut(parent.bays_y_ft ?? [], parent.length_ft, share(box.y0, p.y0, p.y1, parent.length_ft), share(box.y1, p.y0, p.y1, parent.length_ft)) : [],
  };
}

/** The wall with the most dock doors: it becomes the front. */
export function dockWall(space: PlanSpace): Side | null {
  const count: Partial<Record<Side, number>> = {};
  for (const g of space.docks ?? []) if (g.kind === "dock") count[g.side] = (count[g.side] ?? 0) + g.doors;
  return (Object.entries(count) as [Side, number][]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? space.dock_side ?? null;
}

const kindOf = (kind: ZoneKind, name: string): ZoneKind => (kind === "other" && /[ée]lec|m[ée]can|mech|gic|sprink|pompe|pump|chauff|boiler/i.test(name) ? "mechanical" : kind);

/** Areas read by eye put side by side: against a wall when they are close to it, and no longer over their neighbour by a few feet. */
function tidy(zones: Zone[], w: number, l: number): Zone[] {
  const REACH = 6, done: Zone[] = [];
  for (const zone of zones) {
    let x0 = zone.x, x1 = zone.x + zone.width, z0 = zone.z, z1 = zone.z + zone.length;
    if (x0 < REACH) x0 = 0;
    if (z0 < REACH) z0 = 0;
    if (w - x1 < REACH) x1 = w;
    if (l - z1 < REACH) z1 = l;
    for (const o of done) {
      const ox1 = o.x + o.width, oz1 = o.z + o.length, over = Math.min(x1, ox1) - Math.max(x0, o.x), down = Math.min(z1, oz1) - Math.max(z0, o.z);
      if (over <= 0 || down <= 0) continue;
      // Cut on the side where they are the least over each other.
      if (over <= down) { if (x0 < o.x) x1 = o.x; else x0 = ox1; } else if (z0 < o.z) z1 = o.z; else z0 = oz1;
    }
    if (x1 - x0 >= 2 && z1 - z0 >= 2) done.push({ ...zone, x: hundredth(x0), z: hundredth(z0), width: hundredth(x1 - x0), length: hundredth(z1 - z0) });
  }
  return done;
}

/** The study drawn again from a building of the page. `box` is its outline on the walls, `size` what the person typed when
 *  the page does not say it. */
export function drawPlan(s: Saved, found: PlanFindings, chosen: number, page: { px: number; py: number }, box: Box | null, size?: { width: number; length: number }, checks?: PlanCheck[]): Saved {
  const all = spacesOf(found), space = { ...complete(all[chosen], all), building: box ?? all[chosen].building },
    turns = turnsFor(dockWall(space)), across = turns % 2 === 1, turned = turnSpace(space, turns),
    width = size?.width ?? space.width_ft ?? 0, length = size?.length ?? space.length_ft ?? 0,
    [w, l] = across ? [length, width] : [width, length],
    whole = turned.building ?? { x0: 0, y0: 0, x1: 1000, y1: 1000 },
    x = (at: number) => Math.min(w, Math.max(0, ((at - whole.x0) / (whole.x1 - whole.x0)) * w)),
    z = (at: number) => Math.min(l, Math.max(0, ((at - whole.y0) / (whole.y1 - whole.y0)) * l)),
    place = (b: Box) => ({ x: hundredth(x(b.x0)), z: hundredth(z(b.y0)), width: hundredth(x(b.x1) - x(b.x0)), length: hundredth(z(b.y1) - z(b.y0)) });
  const { building, areas } = applyFindings(s.study, { src: "", name: "", px: across ? page.py : page.px, py: across ? page.px : page.py, width: 1, x: 0, z: 0, opacity: 1 }, turned, w, l);
  const front = (kind: "dock" | "drive_in") => (turned.docks ?? []).filter((g) => g.side === "top" && g.kind === kind)
    .flatMap((g) => Array.from({ length: g.doors }, (_, i) => hundredth(x(g.start + ((i + 0.5) * (g.end - g.start)) / g.doors)))).sort((a, b) => a - b);
  // The corners cut out first: a room stops at the wall.
  const zones = tidy([
    ...(turned.recesses ?? []).map((b, i) => ({ id: `outside-${i}`, kind: "other" as const, name: OUTSIDE, ...place(b) })),
    ...areas.map((a) => ({ ...a, kind: kindOf(a.kind, a.name) })),
  ], building.width, building.length);
  const units = space.kind === "unit" || !space.building ? [] : all.filter((u) => u.kind === "unit" && u.building && inside(u.building, space.building!)).map((u) => ({
    name: (u.name ?? "").split(" - ").at(-1) || "Unit", ...(u.area_sqft ? { sqft: u.area_sqft } : {}), ...place(turnSpace(u, turns).building!),
  }));
  const doors = front("dock"), driveIns = front("drive_in"), count = doors.length || space.dock_doors;
  return {
    ...s,
    study: { ...s.study, building, zones },
    lite: {
      ...s.lite, kind: "existing",
      operation: { ...s.lite.operation, ...(count ? { dockDoors: Math.min(200, count) } : {}) },
      confirmed: { ...s.lite.confirmed, building: true, grid: true, zones: !!zones.length },
      plan: { found, chosen, width: building.width, doors, driveIns, units, ...(checks ? { checks } : {}) },
    },
  };
}

/** The study for a share link: the drawing goes with it, not the rest of the sheet. */
export const forShare = (s: Saved): Saved => (s.lite.plan ? { ...s, lite: { ...s.lite, siblings: undefined, plan: { ...s.lite.plan, found: { ...s.lite.plan.found, facts: [], evidence: [], questions: [] }, checks: undefined } } } : s);
