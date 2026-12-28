import { useMemo } from "react";
import type { Study } from "@/warehouse-study";
import Boxes, { box } from "./boxes";
import { plate } from "./textures";

type Aisle = { x: number; z: number; width: number; depth: number };
const MOST = 60;
/** The yellow lines of the aisles and their numbers, hung where a driver enters. */
export default function Signs({ study, aisles }: { study: Study; aisles: Aisle[] }) {
  const lines = useMemo(() => aisles.flatMap((a) => (a.depth >= a.width
      ? [box(a.x + 0.35, 0.028, a.z + a.depth / 2, 0.3, 0.03, a.depth), box(a.x + a.width - 0.35, 0.028, a.z + a.depth / 2, 0.3, 0.03, a.depth)]
      : [box(a.x + a.width / 2, 0.028, a.z + 0.35, a.width, 0.03, 0.3), box(a.x + a.width / 2, 0.028, a.z + a.depth - 0.35, a.width, 0.03, 0.3)])), [aisles]),
    numbered = useMemo(() => aisles.filter((a) => a.depth > a.width).sort((a, c) => a.x - c.x).filter((a, i, all) => !i || a.x - all[i - 1].x > 2), [aisles]),
    y = Math.min(study.building.height - 2, 14);
  return (
    <group name="aisle-signs">
      <Boxes items={lines}><meshStandardMaterial color="#f2b90c" roughness={0.65} /></Boxes>
      {numbered.length <= MOST && numbered.map((a, i) => (
        <mesh key={i} position={[a.x + a.width / 2, y, a.z]} rotation={[0, Math.PI, 0]} raycast={() => null}>
          <planeGeometry args={[4.4, 1.65]} />
          <meshStandardMaterial map={plate(String(i + 1), "AISLE")} transparent roughness={0.6} side={2} />
        </mesh>
      ))}
    </group>
  );
}
