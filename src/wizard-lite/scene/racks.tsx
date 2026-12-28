import { useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bayHeight, bayShelves, layout, palletCells, rackBlocks, rowBox, rowSpec, rowsKey, type Study } from "@/warehouse-study";
import Boxes, { box, Facing, FLAT, Painted, SHEET, type Item } from "./boxes";
import { bracing, cartons, mesh, tiled } from "./textures";

const BEAM = 0.31;
/** Past this many pallets the wood is drawn as one block: nobody sees the boards from there. */
const DETAILED = 5000;
const MOST = 24000;

/** A wooden pallet in a unit cube: x along the stringers. */
function palletGeometry(detailed: boolean) {
  const part = (x: number, y: number, z: number, w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  if (!detailed) return mergeGeometries([part(0, 0.36, 0, 1, 0.26, 1), part(0, -0.1, -0.42, 1, 0.7, 0.1), part(0, -0.1, 0.42, 1, 0.7, 0.1), part(0, -0.1, 0, 1, 0.7, 0.08)])!;
  return mergeGeometries([
    ...Array.from({ length: 7 }, (_, i) => part(-0.45 + i * 0.15, 0.42, 0, 0.105, 0.15, 1)),
    ...[-0.46, 0, 0.46].map((z) => part(0, 0, z, 1, 0.68, 0.045)),
    ...[-0.45, 0, 0.45].map((x) => part(x, -0.42, 0, 0.11, 0.15, 1)),
  ])!;
}
const woods = [palletGeometry(true), palletGeometry(false)];
/** The loads of each product: cardboard first, then two that tell the products apart. */
const TINTS = [["#d6a86c", "#c99b60", "#deb47c"], ["#8fb9c9", "#7eabbd", "#a1c6d4"], ["#a9c08a", "#9ab37a", "#b9cd9d"]];

/** The racking of the study, with its frames, beams, decks and loads. */
export default function Racks({ study }: { study: Study }) {
  const parts = useMemo(() => {
    // Each bay is drawn in the frame of its own row: x across it, z along it. A turned row is a quarter turn of that.
    const bays = layout(study, true).bays,
      put = (list: Item[], turned: boolean | undefined, item: Item) => list.push(turned ? { ...item, at: [item.at[2], item.at[1], item.at[0]], turn: Math.PI / 2 } : item),
      posts: Item[] = [], feet: Item[] = [], beams: Item[] = [], decks: Item[] = [], braces: Item[] = [], shade: Item[] = [], wood: Item[] = [], ends: Item[] = [],
      loads: Item[][] = [[], []];
    let left = MOST;
    bays.forEach((bay, n) => {
      const shelves = bayShelves(bay, study.products, study.system),
        tall = bayHeight(bay, study.products, study.system),
        cells = palletCells(bay);
      // One frame at the start of a bay, and one at its end where no other bay carries on.
      const next = bays[n + 1],
        carriesOn = next && next.row === bay.row && Math.abs(next.z - bay.z - bay.depth) < 0.6;
      for (const block of rackBlocks(bay))
        for (const [z, bottom] of [[bay.z, bay.feet?.[0] ?? 0], ...(carriesOn ? [] : [[bay.z + bay.depth, bay.feet?.[1] ?? 0]])]) {
          const h = tall - bottom;
          if (h <= 0.1) continue;
          for (const x of [block.x + 0.12, block.x + block.width - 0.12]) {
            put(posts, bay.turned, box(x, bottom + h / 2, z, 0.25, h, 0.25));
            if (!bottom) put(feet, bay.turned, box(x, 0.03, z, 0.5, 0.06, 0.5));
          }
          put(braces, bay.turned, box(block.x + block.width / 2, bottom + h / 2, z, block.width - 0.3, h, 1));
        }
      for (let level = 0; level < bay.levels; level++) {
        if (level < (bay.from ?? 0)) continue;
        const y = shelves[level].y, base = level ? y + BEAM : 0.03, mid = bay.z + bay.depth / 2;
        if (level)
          for (const block of rackBlocks(bay)) {
            for (const x of [block.x + 0.1, block.x + block.width - 0.1]) put(beams, bay.turned, box(x, base - 0.2, mid, 0.16, 0.4, bay.depth));
            put(decks, bay.turned, box(block.x + block.width / 2, base, mid, block.width, 1, bay.depth));
          }
        cells.forEach((cell, i) => {
          const held = shelves[level].cells ? shelves[level].cells![i] : (shelves[level].productId ?? bay.productId),
            at = study.products.findIndex((p) => p.id === held);
          if (at < 0 || left-- <= 0) return;
          const p = study.products[at],
            pick = (n * 31 + level * 17 + i * 7) % 11;
          put(wood, bay.turned, box(cell.x, base + cell.rise + 0.23, cell.z, p.palletLength / 12, 0.46, p.palletWidth / 12));
          put(loads[pick % 3 ? 0 : 1], bay.turned, box(cell.x, base + cell.rise + 0.46 + p.height / 24, cell.z, p.length / 12 - 0.1, p.height / 12, p.width / 12 - 0.1, TINTS[at % 3][pick % 3]));
        });
      }
      put(shade, bay.turned, box(bay.x + bay.width / 2, 0.015, bay.z + bay.depth / 2, bay.width + 0.9, 1, bay.depth + 0.5));
    });
    if (study.rows && study.rowsKey === rowsKey(study))
      for (const row of study.rows.filter((r) => r.guards)) {
        const r = rowBox(row, rowSpec(study, row.productId).width);
        // Seen along the row whichever way it runs, then turned with it.
        const o = row.turned ? { x0: r.z0, x1: r.z1, z0: r.x0, z1: r.x1 } : r;
        for (const z of [o.z0 - 0.5, o.z1 + 0.5])
          for (const part of [box((o.x0 + o.x1) / 2, 0.75, z, o.x1 - o.x0 + 0.6, 0.9, 0.35, "#f2b90c"), box(o.x0, 0.7, z, 0.4, 1.4, 0.4, "#f2b90c"), box(o.x1, 0.7, z, 0.4, 1.4, 0.4, "#f2b90c")]) put(ends, row.turned, part);
      }
    return { posts, feet, beams, decks, braces, shade, wood, loads, ends, tallest: Math.max(1, ...bays.map((x) => bayHeight(x, study.products, study.system))) };
  }, [study]);
  const lattice = useMemo(() => tiled(bracing(), 1, Math.max(1, Math.round(parts.tallest / 4.5))), [parts.tallest]),
    wire = useMemo(() => tiled(mesh(), 2, 5), []);
  return (
    <group name="racking">
      <Boxes items={parts.shade} geometry={FLAT}><meshBasicMaterial color="#1a2023" transparent opacity={0.2} depthWrite={false} /></Boxes>
      <Boxes items={parts.posts} cast><meshStandardMaterial color="#1d4f73" roughness={0.45} metalness={0.25} /></Boxes>
      <Boxes items={parts.feet}><meshStandardMaterial color="#1d4f73" roughness={0.5} metalness={0.25} /></Boxes>
      <Boxes items={parts.braces} geometry={SHEET}><meshStandardMaterial alphaMap={lattice} alphaTest={0.45} color="#2a6188" side={THREE.DoubleSide} roughness={0.5} metalness={0.2} /></Boxes>
      <Boxes items={parts.beams} cast><meshStandardMaterial color="#e8691c" roughness={0.45} metalness={0.2} /></Boxes>
      <Facing shown={(c) => c.y < 160}><Boxes items={parts.decks} geometry={FLAT}><meshStandardMaterial alphaMap={wire} alphaTest={0.4} color="#c4ccd0" side={THREE.DoubleSide} metalness={0.4} roughness={0.5} /></Boxes></Facing>
      <Boxes items={parts.wood} geometry={woods[parts.wood.length > DETAILED ? 1 : 0]}><meshStandardMaterial color="#b98f5e" roughness={0.95} /></Boxes>
      <Boxes items={parts.loads[0]} cast receive><meshStandardMaterial map={cartons()} roughness={0.9} /></Boxes>
      <Boxes items={parts.loads[1]} cast receive><meshStandardMaterial map={cartons(true)} roughness={0.35} /></Boxes>
      <Painted items={parts.ends} />
    </group>
  );
}
