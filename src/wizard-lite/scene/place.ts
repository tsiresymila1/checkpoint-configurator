import { buildingResult, type Study, type Zone } from "../../warehouse-study.ts";

type Rect = { x: number; z: number; width: number; depth: number };
export type Stand = { x: number; z: number; yaw: number; pitch: number };
/** The height of the eyes of a person, in feet. */
export const EYES = 5.6;
/** The areas built with walls: nobody walks through them. */
export const isRoom = (z: Pick<Zone, "kind" | "width" | "length">) => (z.kind === "office" || z.kind === "mechanical") && Math.min(z.width, z.length) >= 7;

/** The pallets waiting in a staging area: in lanes, with the front and the way between two lanes left clear. */
export function freight(z: Zone) {
  const nx = Math.floor((z.width - 5) / 5.2), nz = Math.floor((z.length - 5) / 5.4), out: { x: number; z: number; i: number; k: number }[] = [];
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const at = { x: z.x + 2.5 + (i + 0.5) * ((z.width - 5) / nx), z: z.z + 2.5 + (k + 0.5) * ((z.length - 5) / nz), i, k };
      if (at.z > z.z + Math.min(16, z.length * 0.4) && (i * 7 + k * 5) % 9 < 6 && i % 6 < 3 && out.length < 400) out.push(at);
    }
  return out;
}
/** What stops a person walking: the racks, the columns, the rooms and the waiting pallets. */
export function obstacles(study: Study, bays: Rect[]): Rect[] {
  const zones = study.zones ?? [], { columnWidth: w, columnDepth: d } = study.building;
  return [
    ...bays,
    ...buildingResult(study.building).columns.map((c) => ({ x: c.x - w / 2, z: c.z - d / 2, width: w, depth: d })),
    ...zones.filter(isRoom).map((z) => ({ x: z.x, z: z.z, width: z.width, depth: z.length })),
    ...zones.filter((z) => z.kind === "staging").flatMap((z) => freight(z).map((p) => ({ x: p.x - 1.7, z: p.z - 2, width: 3.4, depth: 4 }))),
  ];
}
export const free = (x: number, z: number, b: { width: number; length: number }, blocks: Rect[], room = 1.2) =>
  x > room && z > room && x < b.width - room && z < b.length - room && !blocks.some((r) => x > r.x - room && x < r.x + r.width + room && z > r.z - room && z < r.z + r.depth + room);

/** Looks from one point of the floor to another. The camera looks along -z when its yaw is zero. */
const towards = (x: number, z: number, toX: number, toZ: number, pitch = 0): Stand => ({ x, z, yaw: Math.atan2(x - toX, z - toZ), pitch });

/** At the docks, where the view goes the furthest into the building. */
export function atDocks(study: Study, blocks: Rect[]): Stand {
  const b = study.building,
    staging = (study.zones ?? []).find((z) => z.kind === "staging" && !isRoom(z)),
    front = staging ?? { x: 0, z: 0, width: b.width, length: 20 },
    z = front.z + Math.min(7, front.length / 2),
    to = { x: b.width / 2, z: b.length * 0.8 };
  let best = { x: front.x + front.width / 2, far: -1 };
  for (let x = front.x + 3; x < front.x + front.width - 3; x += 3) {
    if (!free(x, z, b, blocks, 2)) continue;
    // Seen a little from the side, so that the rows are not flat in front.
    const long = Math.hypot(to.x - x, to.z - z), side = Math.min(1, Math.abs(to.x - x) / (b.width * 0.22));
    let far = 0;
    while (far < long && !blocks.some((r) => { const px = x + ((to.x - x) * far) / long, pz = z + ((to.z - z) * far) / long; return px > r.x - 1.5 && px < r.x + r.width + 1.5 && pz > r.z && pz < r.z + r.depth; })) far += 2;
    if (far * (0.6 + side) > best.far) best = { x, far: far * (0.6 + side) };
  }
  return towards(best.x, z, to.x, to.z, 0.04);
}

/** At the head of the aisle nearest to the middle of the building. */
export function inAisle(study: Study, aisles: (Rect & { side: string })[], blocks: Rect[]): Stand {
  const b = study.building,
    long = aisles.filter((a) => a.depth > a.width * 2 || a.width > a.depth * 2).sort((a, c) => Math.abs(a.x + a.width / 2 - b.width / 2) - Math.abs(c.x + c.width / 2 - b.width / 2));
  for (const a of long) {
    const along = a.depth > a.width,
      x = along ? a.x + a.width / 2 : a.x + 4,
      z = along ? a.z + 4 : a.z + a.depth / 2;
    if (free(x, z, b, blocks, 1)) return along ? towards(x, z, x, a.z + a.depth, 0.06) : towards(x, z, a.x + a.width, z, 0.06);
  }
  return atDocks(study, blocks);
}
