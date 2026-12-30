import type { Building, Zone, ZoneKind } from "../../warehouse-study.ts";
import { rules } from "./rules.ts";
import type { Operation, Proposal } from "./types.ts";

export const zoneNames: Record<ZoneKind, string> = {
  staging: "Staging", office: "Office", mechanical: "Mechanical and electrical", picking: "Picking", packing: "Packing", other: "Other",
};
const LEAST = 4;
const half = (n: number) => Math.round(n * 2) / 2;
const id = () => globalThis.crypto?.randomUUID?.() ?? `zone-${Math.random().toString(36).slice(2)}`;
const within = (rule: { share: number; least: number; most: number }, area: number) => Math.min(rule.most, Math.max(rule.least, area * rule.share));
const make = (kind: ZoneKind, x: number, z: number, width: number, length: number): Zone => ({ id: id(), kind, name: zoneNames[kind], x, z, width, length });

/** The docks on the front wall with the staging behind them, the office and the mechanical room at its two ends, then
 *  picking and packing between the staging and the storage. */
export function proposeZones(b: Building, op: Operation): Proposal<Zone[]> {
  const area = b.length * b.width,
    office = within(rules.office.value, area),
    mechanical = within(rules.mechanical.value, area),
    depths = rules.stagingDepth.value,
    doors = op.dockDoors ?? 0,
    asked = doors ? (doors * rules.stagingPerDoor.value + office + mechanical) / b.width : depths.usual,
    depth = Math.min(half(Math.min(depths.most, Math.max(depths.least, asked))), half(b.length / 3)),
    // The two rooms never take more than half of the front wall.
    most = b.width / 4,
    officeWidth = half(Math.min(most, office / depth)),
    mechanicalWidth = half(Math.min(most, Math.max(8, mechanical / depth))),
    staging = b.width - officeWidth - mechanicalWidth,
    zones = [
      make("office", 0, 0, officeWidth, depth),
      make("staging", officeWidth, 0, staging, depth),
      make("mechanical", officeWidth + staging, 0, mechanicalWidth, depth),
    ];
  const sizes = [op.picking ? within(rules.picking.value, area) : 0, op.packing ? within(rules.packing.value, area) : 0],
    both = sizes[0] + sizes[1];
  if (both) {
    const strip = Math.max(LEAST, Math.min(half(both / b.width), half(b.length / 4))),
      first = half((b.width * sizes[0]) / both);
    if (first) zones.push(make("picking", 0, depth, first, strip));
    if (b.width - first > 0) zones.push(make("packing", first, depth, b.width - first, strip));
  }
  const missing: string[] = [];
  if (!doors) missing.push("number of dock doors");
  if (op.picking === undefined) missing.push("whether orders are picked");
  const fit = Math.floor(staging / rules.doorWidth.value);
  return {
    values: zones,
    reason: [
      doors ? `Staging sized for ${doors} dock doors.` : "Staging at a usual depth, as the number of dock doors is not known.",
      doors > fit ? `Only about ${fit} doors fit on this wall.` : "",
      "Sizes are working assumptions: move or resize any area.",
    ].filter(Boolean).join(" "),
    missing,
  };
}

/** The zone kept on the floor, in half feet. */
export function fitZone(z: Zone, b: Building): Zone {
  const width = Math.min(b.width, Math.max(LEAST, half(z.width))),
    length = Math.min(b.length, Math.max(LEAST, half(z.length)));
  return { ...z, width, length, x: Math.min(b.width - width, Math.max(0, half(z.x))), z: Math.min(b.length - length, Math.max(0, half(z.z))) };
}

/** A zone being moved draws itself to the walls and to the edges of the others. */
export function snapZone(z: Zone, others: Zone[], b: Building, reach = 3): Zone {
  const pull = (at: number, size: number, edges: number[]) => {
    const shifts = edges.flatMap((e) => [e - at, e - (at + size)]).filter((d) => Math.abs(d) <= reach);
    return at + (shifts.length ? shifts.reduce((a, c) => (Math.abs(c) < Math.abs(a) ? c : a)) : 0);
  };
  return fitZone({
    ...z,
    x: pull(z.x, z.width, [0, b.width, ...others.flatMap((o) => [o.x, o.x + o.width])]),
    z: pull(z.z, z.length, [0, b.length, ...others.flatMap((o) => [o.z, o.z + o.length])]),
  }, b);
}

/** A new area, in the first free place found from the front; undefined when the floor is taken. */
export function addZone(kind: ZoneKind, zones: Zone[], b: Building): Zone | undefined {
  const width = Math.min(40, b.width), length = Math.min(30, b.length);
  for (let z = 0; z + length <= b.length; z += 5)
    for (let x = 0; x + width <= b.width; x += 5) {
      const next = make(kind, x, z, width, length);
      if (!zones.some((o) => overlap(o, next))) return next;
    }
}

/** The same area as close to the docks, on the front wall, as the others leave room for. */
export function besideDocks(zone: Zone, zones: Zone[], b: Building): Zone {
  const others = zones.filter((z) => z.id !== zone.id);
  for (const z of [0, ...others.map((o) => o.z + o.length)].sort((a, c) => a - c))
    for (const x of [0, ...others.map((o) => o.x + o.width)]) {
      const next = { ...zone, x, z };
      if (x + zone.width <= b.width && z + zone.length <= b.length && !others.some((o) => overlap(o, next))) return next;
    }
  return zone;
}

const overlap = (a: Zone, c: Zone) => a.x < c.x + c.width - 1e-6 && a.x + a.width > c.x + 1e-6 && a.z < c.z + c.length - 1e-6 && a.z + a.length > c.z + 1e-6;
export const overlaps = (zones: Zone[]): [Zone, Zone][] => zones.flatMap((a, i) => zones.slice(i + 1).filter((c) => overlap(a, c)).map((c) => [a, c] as [Zone, Zone]));

/** Every area with its share of the building; what is left is for storage. */
export function areas(b: Building, zones: Zone[] = []) {
  const total = b.length * b.width,
    list = zones.map((z) => ({ id: z.id, kind: z.kind as ZoneKind | "storage", name: z.name, sqft: z.width * z.length })),
    storage = Math.max(0, total - list.reduce((n, z) => n + z.sqft, 0));
  return [...list, { id: "storage", kind: "storage" as const, name: "Storage", sqft: storage }].map((z) => ({ ...z, percent: total ? (z.sqft / total) * 100 : 0 }));
}
