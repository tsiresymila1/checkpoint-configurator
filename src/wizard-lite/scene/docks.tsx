import { useMemo } from "react";
import * as THREE from "three";
import type { Building } from "@/warehouse-study";
import Boxes, { box, Painted, SHEET, type Item } from "./boxes";
import { dockDoor, hazard, panel, plate, tiled } from "./textures";

export const DOOR = { width: 9, height: 10, pitch: 13 };
const TRAILER = { width: 8.5, height: 9.4, length: 48, floor: 0 };

/** Where the doors stand on the front wall: evenly over the staging area, as many as fit. */
export function doorPlaces(b: Building, asked: number, from = 0, to = b.width): number[] {
  const room = to - from,
    count = Math.min(asked, Math.max(0, Math.floor((room - 2) / DOOR.pitch)));
  return Array.from({ length: count }, (_, i) => from + (room * (i + 0.5)) / count);
}
/** One door out of three is open, on a trailer being unloaded. */
export const isOpen = (i: number) => i % 3 === 1;

/** Inside, along the wall: the doors, their numbers, the levelers and the bollards. */
export function DockWall({ places }: { places: number[] }) {
  const levelers = useMemo(() => places.map((x) => box(x, 0.04, 3.2, 6.5, 0.08, 6)), [places]),
    closed = useMemo(() => places.filter((_, i) => !isOpen(i)).map((x) => box(x, DOOR.height / 2, 0.12, DOOR.width, DOOR.height, 1)), [places]),
    frames = useMemo(() => places.flatMap((x) => [
      box(x - DOOR.width / 2 - 0.25, DOOR.height / 2, 0.2, 0.5, DOOR.height + 0.4, 0.4, "#5a6870"),
      box(x + DOOR.width / 2 + 0.25, DOOR.height / 2, 0.2, 0.5, DOOR.height + 0.4, 0.4, "#5a6870"),
      box(x, DOOR.height + 0.35, 0.2, DOOR.width + 1, 0.7, 0.4, "#5a6870"),
      box(x - DOOR.width / 2 - 0.9, 1.9, 1.2, 0.5, 3.8, 0.5, "#f2b90c"),
      box(x + DOOR.width / 2 + 0.9, 1.9, 1.2, 0.5, 3.8, 0.5, "#f2b90c"),
    ]), [places]),
    stripes = useMemo(() => tiled(hazard(), 8, 1), []);
  return (
    <group name="dock-doors">
      <Boxes items={closed} geometry={SHEET} receive><meshStandardMaterial map={dockDoor()} roughness={0.6} /></Boxes>
      <Painted items={frames} roughness={0.5} />
      <Boxes items={levelers} receive><meshStandardMaterial color="#7e878c" metalness={0.5} roughness={0.5} /></Boxes>
      <Boxes items={places.map((x) => box(x, 0.1, 6.3, 6.5, 0.05, 0.35))}><meshStandardMaterial map={stripes} /></Boxes>
      {places.map((x, i) => (
        <mesh key={x} position={[x, DOOR.height + 2, 0.25]} raycast={() => null}>
          <planeGeometry args={[3.6, 0.9 * 1.9]} />
          <meshStandardMaterial map={plate(String(i + 1), "DOCK")} transparent roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

/** Outside, against the wall: a trailer at the open doors, lit inside. */
export function Trailers({ places }: { places: number[] }) {
  const at = useMemo(() => places.filter((_, i) => isOpen(i)), [places]);
  const parts = useMemo(() => {
    const { width: w, height: h, length: l } = TRAILER,
      shell: Item[] = [], inside: Item[] = [], black: Item[] = [], goods: Item[] = [];
    for (const x of at) {
      const z = -l / 2 - 0.6;
      shell.push(box(x, h + 0.1, z, w, 0.2, l), box(x - w / 2, h / 2, z, 0.2, h, l), box(x + w / 2, h / 2, z, 0.2, h, l), box(x, h / 2, -l - 0.6, w, h, 0.2));
      inside.push(box(x, 0.02, z, w - 0.3, 0.1, l));
      black.push(box(x, -2, -l * 0.8, w - 1.4, 2.2, 8), box(x, -1.2, z, 2.8, 0.7, l - 2));
      for (let k = 0; k < 5; k++) for (const side of [-1, 1]) goods.push(box(x + side * 1.95, 2.7, -14 - k * 4.6, 3.6, 5, 4.1, k % 2 ? "#c69a63" : "#b98d58"));
    }
    return { shell, inside, black, goods };
  }, [at]);
  const ribs = useMemo(() => tiled(panel(), 3, 1), []);
  return (
    <group name="trailers">
      <Boxes items={parts.shell} cast><meshStandardMaterial map={ribs} roughness={0.45} side={THREE.DoubleSide} /></Boxes>
      <Boxes items={parts.inside}><meshStandardMaterial color="#8a6a45" roughness={0.9} /></Boxes>
      <Boxes items={parts.black}><meshStandardMaterial color="#23282b" roughness={0.9} /></Boxes>
      <Painted items={parts.goods} />
    </group>
  );
}
