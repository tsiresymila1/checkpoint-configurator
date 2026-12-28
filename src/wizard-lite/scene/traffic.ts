import type { Study } from "../../warehouse-study.ts";
import { free, isRoom } from "./place.ts";
import type { Mover } from "./truck";

type Rect = { x: number; z: number; width: number; depth: number };
/** A few trucks and people where they would be: loaded at the staging, one down an aisle. They show the scale, not the fleet. */
export function placeMovers(study: Study, aisles: Rect[], blocks: Rect[], viewer: { x: number; z: number }): { trucks: Mover[]; people: { x: number; z: number }[] } {
  const b = study.building, reach = study.truck !== "counter",
    staging = (study.zones ?? []).find((z) => z.kind === "staging" && !isRoom(z)),
    front = staging ?? { x: 0, z: 0, width: b.width, length: Math.min(40, b.length / 4) },
    trucks: Mover[] = [], people: { x: number; z: number }[] = [];
  /** Nothing stands in front of the person looking. */
  const clear = (x: number, z: number, room: number) => Math.hypot(x - viewer.x, z - viewer.z) > room;
  const add = (x: number, z: number, facing: 1 | -1, load: boolean, slim: boolean) => { if (free(x, z, b, blocks, 5) && clear(x, z, 26)) trucks.push({ x, z, facing, load, reach: slim }); };
  for (const [at, load] of [[0.3, true], [0.62, false], [0.85, true]] as const) add(front.x + front.width * at, front.z + Math.min(11, front.length / 2), load ? 1 : -1, load, false);
  const long = aisles.filter((a) => a.depth > 60 && a.width >= 6);
  for (const at of [0.3, 0.72]) {
    const a = long[Math.floor(long.length * at)];
    if (a) trucks.push({ x: a.x + a.width / 2, z: a.z + a.depth * (at + 0.12), facing: 1, reach, load: true });
  }
  for (const [x, z] of [[0.45, 0.62], [0.6, 0.35]]) {
    const p = { x: front.x + front.width * x, z: front.z + front.length * z };
    if (free(p.x, p.z, b, blocks, 1.5) && clear(p.x, p.z, 14)) people.push(p);
  }
  return { trucks, people };
}
