import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Building, buildingResult } from "@/warehouse-study";
import Boxes, { box, Facing, FLAT, SHEET } from "./boxes";
import { DOOR } from "../domain/doors";
import { DockWall, isOpen, Trailers } from "./docks";
import { asphalt, concrete, deck, joist, panel, tiled } from "./textures";

/** The roof structure stands above the clear height (ft). */
export const ROOF = 4;
type Grid = ReturnType<typeof buildingResult>;

/** The front wall is cut where a dock door is open. */
function wallShape(width: number, height: number, open: number[]) {
  const shape = new THREE.Shape([[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => new THREE.Vector2(x, y)));
  for (const x of open) shape.holes.push(new THREE.Path([[-1, 0], [-1, 1], [1, 1], [1, 0]].map(([s, y]) => new THREE.Vector2(x + (s * DOOR.width) / 2, 0.02 + y * DOOR.height))));
  return new THREE.ShapeGeometry(shape);
}

/** A wall, drawn only from inside: seen from outside the building opens like a cut model. */
function Wall({ width, height, at, turn, shown, open = [], children }: { width: number; height: number; at: [number, number, number]; turn: number; shown: (c: THREE.Vector3) => boolean; open?: number[]; children?: React.ReactNode }) {
  const geometry = useMemo(() => wallShape(width, height, open), [width, height, open]),
    skin = useMemo(() => tiled(panel(), 1 / 8, 1 / 8), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <Facing shown={shown}>
      <group position={at} rotation={[0, turn, 0]}>
        <mesh geometry={geometry} receiveShadow raycast={() => null}><meshStandardMaterial map={skin} roughness={0.7} side={THREE.DoubleSide} /></mesh>
        <mesh position={[width / 2, 2, 0.03]} raycast={() => null} visible={!open.length}><planeGeometry args={[width, 4]} /><meshStandardMaterial color="#aab4b9" roughness={0.8} /></mesh>
      </group>
      {children}
    </Facing>
  );
}

const NONE: number[] = [];
/** The building as it stands: ground, slab, columns, walls, roof, lights and docks. */
export default function Shell({ building: b, grid, doors, clash }: { building: Building; grid: Grid; doors: number[]; /** The columns in the way of the racks, in red. */ clash?: { x: number; z: number }[] }) {
  const eave = b.height + ROOF, w = b.width, l = b.length, reach = Math.max(w, l);
  const floor = useMemo(() => tiled(concrete(), w / 20, l / 20), [w, l]),
    ground = useMemo(() => tiled(asphalt(), reach / 8, reach / 8), [reach]),
    ceiling = useMemo(() => tiled(deck(), w / 1.5, 1), [w]),
    web = useMemo(() => tiled(joist(), w / 5, 1), [w]),
    girderWeb = useMemo(() => tiled(joist(), l / 6, 1), [l]);
  const open = useMemo(() => (doors.length ? doors.filter((_, i) => isOpen(i)) : NONE), [doors]);
  const steel = useMemo(() => {
    // The size of a column counts its protection: the steel inside is thinner.
    const posts = grid.columns.map((c) => box(c.x, eave / 2 - 0.4, c.z, b.columnWidth * 0.55, eave - 0.8, b.columnDepth * 0.55)),
      sleeves = grid.columns.filter((c) => c.x > 0.1 && c.x < w - 0.1 && c.z > 0.1 && c.z < l - 0.1).map((c) => box(c.x, 2, c.z, b.columnWidth, 4, b.columnDepth)),
      step = Math.max(6, l / 120),
      joists = Array.from({ length: Math.floor(l / step) }, (_, i) => box(w / 2, eave - 1.3, (i + 0.5) * step, w, 2.4, 1)),
      lines = [...new Set(grid.columns.map((c) => c.x))].filter((x) => x > 0.1 && x < w - 0.1),
      girders = lines.map((x) => ({ ...box(x, eave - 1.9, l / 2, l, 3, 1), turn: Math.PI / 2 }));
    const across = Math.max(1, Math.round(w / Math.max(20, w / 18))), along = Math.max(1, Math.round(l / Math.max(18, l / 30))), lamps = [];
    for (let i = 0; i < across; i++) for (let k = 0; k < along; k++) lamps.push(box(((i + 0.5) * w) / across, eave - 3.1, ((k + 0.5) * l) / along, 1.3, 0.28, 5));
    return { posts, sleeves, joists, girders, lamps };
  }, [grid, eave, w, l, b.columnWidth, b.columnDepth]);
  return (
    <group name="building">
      <mesh position={[w / 2, -1.1, l / 2]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}><circleGeometry args={[reach * 4, 48]} /><meshStandardMaterial map={ground} roughness={1} /></mesh>
      <mesh name="building-floor" position={[w / 2, -0.6, l / 2]} receiveShadow><boxGeometry args={[w + 1.2, 0.7, l + 1.2]} /><meshStandardMaterial color="#9b9f9e" /></mesh>
      <mesh position={[w / 2, 0, l / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={() => null}><planeGeometry args={[w, l]} /><meshStandardMaterial map={floor} roughness={0.42} metalness={0.02} envMapIntensity={0.7} /></mesh>
      <Boxes items={steel.posts} cast receive><meshStandardMaterial color="#d3d8d9" roughness={0.6} metalness={0.1} /></Boxes>
      <Boxes items={steel.sleeves}><meshStandardMaterial color="#f2b90c" roughness={0.6} /></Boxes>
      {!!clash?.length && <Boxes items={clash.map((c) => box(c.x, eave / 2 - 0.4, c.z, b.columnWidth * 1.04, eave - 0.8, b.columnDepth * 1.04))}><meshStandardMaterial color="#d92d20" roughness={0.6} /></Boxes>}
      <Wall width={w} height={eave} at={[0, 0, 0]} turn={0} open={open} shown={(c) => c.z > 0}><DockWall places={doors} /></Wall>
      <Wall width={w} height={eave} at={[w, 0, l]} turn={Math.PI} shown={(c) => c.z < l} />
      <Wall width={l} height={eave} at={[0, 0, l]} turn={Math.PI / 2} shown={(c) => c.x > 0} />
      <Wall width={l} height={eave} at={[w, 0, 0]} turn={-Math.PI / 2} shown={(c) => c.x < w} />
      <Trailers places={doors} />
      <Facing shown={(c) => c.y < eave}>
        <mesh position={[w / 2, eave, l / 2]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}><planeGeometry args={[w, l]} /><meshStandardMaterial map={ceiling} roughness={0.7} emissive="#ffffff" emissiveIntensity={0.12} /></mesh>
        <Boxes items={steel.joists} geometry={SHEET}><meshStandardMaterial map={web} alphaMap={web} alphaTest={0.4} color="#dfe4e6" side={THREE.DoubleSide} roughness={0.6} /></Boxes>
        <Boxes items={steel.girders} geometry={SHEET}><meshStandardMaterial map={girderWeb} alphaMap={girderWeb} alphaTest={0.4} color="#cfd6d9" side={THREE.DoubleSide} roughness={0.6} /></Boxes>
        <Boxes items={steel.lamps}><meshStandardMaterial color="#ffffff" emissive="#fffaf0" emissiveIntensity={2.2} toneMapped={false} /></Boxes>
      </Facing>
      <Boxes items={steel.lamps.map((x) => ({ at: [x.at[0], 0.012, x.at[2]] as [number, number, number], size: [9, 1, 14] as [number, number, number] }))} geometry={FLAT}><meshBasicMaterial color="#ffffff" transparent opacity={0.05} depthWrite={false} /></Boxes>
    </group>
  );
}
