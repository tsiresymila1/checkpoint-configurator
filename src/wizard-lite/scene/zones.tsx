import { useMemo, useRef, useState } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { Building, Zone } from "@/warehouse-study";
import { zoneColors } from "@/WarehouseZones";
import { snapZone } from "../domain/zones";
import Boxes, { box, Facing, FLAT, Painted } from "./boxes";
import { isRoom } from "./place";
import { furnish } from "./rooms";
import { cartons, plate } from "./textures";

const INK: Record<Zone["kind"], string> = { staging: "#8a5a00", office: "#234f94", mechanical: "#5a3d8a", picking: "#1f6b43", packing: "#a03d22", other: "#4b565b" };

/** The name of an area on a board facing the viewer. It keeps its size on the screen when the building is seen whole. */
export function Board({ at, text, note, ground, inside }: { at: [number, number, number]; text: string; note?: string; ground: string; inside: boolean }) {
  const map = useMemo(() => plate(text, note, "#ffffff", ground), [text, note, ground]),
    wide = inside ? 9 : 0.095;
  return (
    <sprite position={at} scale={[wide, wide * (note ? 0.375 : 0.25), 1]} raycast={() => null} renderOrder={inside ? 0 : 5}>
      {/* Made again when the view changes: how its size is worked out is fixed when it is built. */}
      <spriteMaterial key={String(inside)} map={map} sizeAttenuation={inside} depthTest={inside} transparent toneMapped={false} />
    </sprite>
  );
}

type Hands = { onSelect?: (id: string) => void; onMove?: (zone: Zone) => void };
/** An area taken by its floor and let go somewhere else: it follows the pointer, and is only changed when released. */
function useZoneDrag(zone: Zone, others: Zone[], building: Building, { onSelect, onMove }: Hands) {
  const [draft, setDraft] = useState<Zone>(),
    held = useRef<{ x: number; z: number; now: Zone }>(undefined),
    { controls, invalidate } = useThree();
  const floor = (e: ThreeEvent<PointerEvent>) => e.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  const orbit = (on: boolean) => { if (controls) (controls as unknown as { enabled: boolean }).enabled = on; };
  const end = () => {
    const now = held.current?.now;
    held.current = undefined;
    orbit(true);
    setDraft(undefined);
    if (now && (now.x !== zone.x || now.z !== zone.z)) onMove?.(now);
  };
  const events = onSelect && {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      const p = e.button === 0 && floor(e);
      if (!p) return;
      e.stopPropagation();
      onSelect(zone.id);
      if (!onMove) return;
      (e.target as Element).setPointerCapture(e.pointerId);
      held.current = { x: p.x, z: p.z, now: zone };
      orbit(false);
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      const p = held.current && floor(e);
      if (!held.current || !p) return;
      e.stopPropagation();
      held.current.now = snapZone({ ...zone, x: zone.x + p.x - held.current.x, z: zone.z + p.z - held.current.z }, others, building);
      setDraft(held.current.now);
      invalidate();
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
  return { shown: draft ?? zone, events };
}

function Area({ zone, others, building, selected, inside, ...hands }: Hands & { zone: Zone; others: Zone[]; building: Building; selected: boolean; inside: boolean }) {
  const { shown: z, events } = useZoneDrag(zone, others, building, hands);
  const parts = useMemo(() => furnish(z, building), [z, building]),
    room = isRoom(z),
    x = z.x + z.width / 2, m = z.z + z.length / 2,
    edge = useMemo(() => {
      const t = selected ? 0.9 : 0.45, y = 0.03;
      return [box(x, y, z.z + t / 2, z.width, 0.04, t), box(x, y, z.z + z.length - t / 2, z.width, 0.04, t), box(z.x + t / 2, y, m, t, 0.04, z.length), box(z.x + z.width - t / 2, y, m, t, 0.04, z.length)];
    }, [z, selected, x, m]);
  return (
    <group name={`zone-${z.kind}`}>
      <mesh position={[x, 0.022, m]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow {...events}>
        <planeGeometry args={[z.width, z.length]} />
        <meshStandardMaterial color={zoneColors[z.kind]} transparent opacity={room ? 1 : inside ? 0.2 : 0.78} roughness={0.75} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <Boxes items={edge}><meshStandardMaterial color={selected ? "#e8691c" : room ? INK[z.kind] : "#f2b90c"} roughness={0.7} /></Boxes>
      <Painted items={parts.solid} roughness={0.7} />
      <Boxes items={parts.loads} cast receive><meshStandardMaterial map={cartons()} roughness={0.85} /></Boxes>
      <Boxes items={parts.glass}><meshStandardMaterial color="#b9d9e6" transparent opacity={0.28} roughness={0.08} metalness={0.2} depthWrite={false} /></Boxes>
      {/* The ceiling of a room, taken off when it is seen from above. */}
      {room && <Facing shown={(c) => c.y < parts.high}><Boxes items={[box(x, parts.high, m, z.width, 1, z.length)]} geometry={FLAT}><meshStandardMaterial color="#e4e7e8" side={THREE.DoubleSide} roughness={0.9} /></Boxes></Facing>}
      <Board at={[x, (room ? parts.high : 8) + (inside ? 2.4 : 5), m]} text={z.name} note={`${Math.round(z.width * z.length).toLocaleString("en-CA")} sqft`} ground={INK[z.kind]} inside={inside} />
    </group>
  );
}

/** The zoning, built: rooms with their walls, painted areas with what they are for. */
export default function Zones({ zones, building, selected, inside, ...hands }: Hands & { zones: Zone[]; building: Building; selected?: string | null; inside: boolean }) {
  return <>{zones.map((z) => <Area key={z.id} zone={z} others={zones.filter((o) => o.id !== z.id)} building={building} selected={selected === z.id} inside={inside} {...hands} />)}</>;
}
