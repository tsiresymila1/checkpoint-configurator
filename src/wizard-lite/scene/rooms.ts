import type { Building, Zone } from "@/warehouse-study";
import { box, type Item } from "./boxes";
import { freight, isRoom } from "./place";

export type Furniture = { solid: Item[]; glass: Item[]; loads: Item[] };
const WHITE = "#f1f2f0", WOOD = "#c9a67a", DARK = "#2b3338", STEEL = "#8b969c";
/** The places of a grid inside an area, with a margin around, never more than `most`. */
function grid(z: Zone, stepX: number, stepZ: number, margin: number, most = 60) {
  const nx = Math.floor((z.width - 2 * margin) / stepX), nz = Math.floor((z.length - 2 * margin) / stepZ), out: { x: number; z: number; i: number; k: number }[] = [];
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) if (out.length < most) out.push({ x: z.x + margin + (i + 0.5) * ((z.width - 2 * margin) / nx), z: z.z + margin + (k + 0.5) * ((z.length - 2 * margin) / nz), i, k });
  return out;
}

/** The partitions of a room, with a door on the side of the building, and windows for an office. */
function partitions(z: Zone, b: Building, high: number, windows: boolean): Pick<Furniture, "solid" | "glass"> {
  const solid: Item[] = [], glass: Item[] = [], T = 0.4;
  const side = (alongX: boolean, at: number, from: number, to: number, door: boolean) => {
    const wall = (a: number, c: number, low: number, top: number, list: Item[], color?: string, thick = T) => {
      if (c - a < 0.05 || top - low < 0.05) return;
      list.push(alongX ? box((a + c) / 2, (low + top) / 2, at, c - a, top - low, thick, color) : box(at, (low + top) / 2, (a + c) / 2, thick, top - low, c - a, color));
    };
    const opening = door && to - from > 8 ? [(from + to) / 2 - 1.75, (from + to) / 2 + 1.75] : null;
    for (const [a, c] of opening ? [[from, opening[0]], [opening[1], to]] : [[from, to]]) {
      if (!windows || c - a < 6) { wall(a, c, 0, high, solid, WHITE); continue; }
      wall(a, c, 0, 3, solid, WHITE);
      wall(a, c, 7.4, high, solid, WHITE);
      const panes = Math.max(1, Math.round((c - a) / 6)), each = (c - a) / panes;
      for (let i = 0; i <= panes; i++) wall(Math.max(a, a + i * each - 0.2), Math.min(c, a + i * each + 0.2), 3, 7.4, solid, DARK);
      wall(a, c, 3, 7.4, glass, undefined, 0.08);
    }
    if (opening) {
      wall(opening[0], opening[1], 7, high, solid, WHITE);
      wall(opening[0], opening[1], 0, 7, solid, windows ? WOOD : "#5b6a72", 0.2);
    }
  };
  // No partition against the walls of the building.
  const x1 = z.x + z.width, z1 = z.z + z.length, inner = { left: z.x > 1, right: x1 < b.width - 1, front: z.z > 1, back: z1 < b.length - 1 };
  const door = inner.back ? "back" : inner.front ? "front" : inner.right ? "right" : "left";
  if (inner.back) side(true, z1 - T / 2, z.x, x1, door === "back");
  if (inner.front) side(true, z.z + T / 2, z.x, x1, door === "front");
  if (inner.right) side(false, x1 - T / 2, z.z, z1, door === "right");
  if (inner.left) side(false, z.x + T / 2, z.z, z1, door === "left");
  return { solid, glass };
}

/** What stands in each area, so that it is recognised without reading its name. */
export function furnish(z: Zone, b: Building): Furniture & { high: number } {
  const solid: Item[] = [], loads: Item[] = [], glass: Item[] = [], high = Math.min(z.kind === "office" ? 10 : 12, b.height);
  if (isRoom(z)) {
    const room = partitions(z, b, high, z.kind === "office");
    solid.push(...room.solid);
    glass.push(...room.glass);
  }
  if (z.kind === "office")
    for (const p of grid(z, 9, 9, 2)) solid.push(box(p.x, 2.4, p.z, 5, 0.15, 2.5, WOOD), box(p.x - 2.3, 1.2, p.z, 0.15, 2.4, 2.3, STEEL), box(p.x + 2.3, 1.2, p.z, 0.15, 2.4, 2.3, STEEL), box(p.x, 3.4, p.z - 0.6, 2, 1.2, 0.12, DARK), box(p.x, 1.5, p.z + 2.2, 1.6, 0.3, 1.6, "#33556e"), box(p.x, 2.6, p.z + 2.9, 1.6, 1.9, 0.2, "#33556e"));
  if (z.kind === "mechanical") {
    for (const p of grid(z, 5, 9, 2, 24)) solid.push(p.k % 2 ? box(p.x, 2.2, p.z, 3.2, 4.4, 3.2, "#5f7f8f") : box(p.x, 3.5, p.z, 3, 7, 1.8, "#aab3b7"), p.k % 2 ? box(p.x, 4.8, p.z, 1.2, 0.8, 1.2, STEEL) : box(p.x, 4.6, p.z + 0.95, 1.6, 1.6, 0.08, "#f2b90c"));
  }
  if (z.kind === "staging")
    for (const p of freight(z)) {
      solid.push(box(p.x, 0.25, p.z, 3.4, 0.46, 4, "#b98f5e"));
      loads.push(box(p.x, 0.5 + 2.1, p.z, 3.3, 4.2, 3.9, (p.i + p.k) % 3 ? "#d6a86c" : "#e6ddcf"));
    }
  if (z.kind === "picking")
    for (const p of grid(z, 8.4, 9, 2, 80)) {
      for (const s of [-1, 1]) for (const d of [-1, 1]) solid.push(box(p.x + s * 3.9, 3.6, p.z + d * 0.9, 0.16, 7.2, 0.16, "#3d5a68"));
      for (const y of [0.5, 2.3, 4.1, 5.9]) {
        solid.push(box(p.x, y, p.z, 7.8, 0.12, 2, STEEL));
        for (let k = 0; k < 5; k++) if ((p.i + p.k + k + Math.round(y)) % 6) solid.push(box(p.x - 3.1 + k * 1.55, y + 0.6, p.z, 1.3, 1, 1.7, ["#2f7ea6", "#e0a62e", "#d7dcde"][(k + p.k) % 3]));
      }
    }
  if (z.kind === "packing")
    for (const p of grid(z, 11, 11, 2, 60)) solid.push(box(p.x, 2.9, p.z, 7, 0.2, 3, WOOD), ...[-3.2, 3.2].map((s) => box(p.x + s, 1.4, p.z, 0.2, 2.8, 2.6, STEEL)), box(p.x - 1.6, 3.6, p.z, 1.6, 1.2, 1.4, "#cfa06a"), box(p.x + 1.5, 3.4, p.z + 0.2, 1.3, 0.8, 1.2, "#cfa06a"), box(p.x, 5.6, p.z - 1.4, 7, 0.15, 0.9, STEEL), box(p.x - 3.2, 4.3, p.z - 1.4, 0.15, 2.6, 0.15, STEEL), box(p.x + 3.2, 4.3, p.z - 1.4, 0.15, 2.6, 0.15, STEEL));
  return { solid, glass, loads, high };
}
