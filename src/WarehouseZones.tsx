import type { Study, Zone, ZoneKind } from "./warehouse-study";

/** The areas of the floor kept for something else than storage, as the plan and the 3D view show them. */
export const zoneColors: Record<ZoneKind, string> = {
  staging: "#f2c879",
  office: "#a9c3ea",
  mechanical: "#c5b3dc",
  picking: "#a8d8b9",
  packing: "#f0b3a0",
  other: "#c9c9c9",
};

export function ZonePlan({ study }: { study: Study }) {
  return (study.zones ?? []).map((z) => {
    // A narrow area has its name along it.
    const tall = z.length > z.width * 1.5,
      size = Math.min((tall ? z.length : z.width) / Math.max(6, z.name.length * 0.62), (tall ? z.width : z.length) / 3.2, Math.max(study.building.width, study.building.length) / 45),
      x = z.x + z.width / 2,
      y = z.z + z.length / 2;
    return (
      <g key={z.id} pointerEvents="none">
        <rect x={z.x} y={z.z} width={z.width} height={z.length} fill={zoneColors[z.kind]} stroke="#51636b" strokeWidth={0.3} />
        <g transform={tall ? `rotate(-90 ${x} ${y})` : undefined} textAnchor="middle" fill="#1d2b33">
          <text x={x} y={y} fontSize={size} fontWeight={600}>{z.name}</text>
          <text x={x} y={y + size * 1.25} fontSize={size * 0.85}>{Math.round(z.width * z.length).toLocaleString("en-CA")} sqft</text>
        </g>
      </g>
    );
  });
}

export function ZoneFloor({ zones = [] }: { zones?: Zone[] }) {
  return zones.map((z) => (
    <mesh key={z.id} name={`zone-${z.kind}`} position={[z.x + z.width / 2, 0.03, z.z + z.length / 2]}>
      <boxGeometry args={[z.width, 0.06, z.length]} />
      <meshStandardMaterial color={zoneColors[z.kind]} roughness={0.9} />
    </mesh>
  ));
}
