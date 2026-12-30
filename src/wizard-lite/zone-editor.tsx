import { useRef, type PointerEvent, type RefObject } from "react";
import type { Building, Zone } from "@/warehouse-study";
import { fitZone, overlaps, snapZone } from "./domain/zones";

type Drag = { zone: Zone; kind: "move" | "size"; x: number; z: number };

/** The areas on the 2D plan: drag one to move it, its corner to resize it. With rows under it, the floor stays theirs. */
export default function ZoneEditor({ zones, building, selected, rows, svg, onSelect, onChange }: {
  zones: Zone[]; building: Building; selected: string | null; rows: boolean; svg: RefObject<SVGSVGElement | null>;
  onSelect: (id: string | null) => void; onChange: (zones: Zone[]) => void;
}) {
  const drag = useRef<Drag | null>(null),
    size = Math.max(building.width, building.length) / 55,
    clash = new Set(overlaps(zones).flat().map((z) => z.id));
  const point = (e: PointerEvent) => {
    const matrix = svg.current?.getScreenCTM();
    return matrix ? new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()) : null;
  };
  const start = (e: PointerEvent<SVGRectElement>, zone: Zone, kind: Drag["kind"]) => {
    const p = e.button === 0 && point(e);
    if (!p) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { zone, kind, x: p.x, z: p.y };
    onSelect(zone.id);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current, p = d && point(e);
    if (!d || !p) return;
    const dx = p.x - d.x, dz = p.y - d.z,
      others = zones.filter((z) => z.id !== d.zone.id),
      next = d.kind === "move"
        ? snapZone({ ...d.zone, x: d.zone.x + dx, z: d.zone.z + dz }, others, building)
        : fitZone({ ...d.zone, width: Math.min(d.zone.width + dx, building.width - d.zone.x), length: Math.min(d.zone.length + dz, building.length - d.zone.z) }, building);
    const now = zones.find((z) => z.id === d.zone.id);
    if (now && (now.x !== next.x || now.z !== next.z || now.width !== next.width || now.length !== next.length)) onChange(zones.map((z) => (z.id === next.id ? next : z)));
  };
  const events = { onPointerMove: move, onPointerUp: () => { drag.current = null; }, onPointerCancel: () => { drag.current = null; } };
  return (
    <g className="wl-zone-editor">
      {!rows && <rect width={building.width} height={building.length} fill="transparent" onPointerDown={() => onSelect(null)} />}
      {zones.map((z) => (
        <g key={z.id}>
          <rect data-zone={z.kind} x={z.x} y={z.z} width={z.width} height={z.length} fill={clash.has(z.id) ? "#c0392b" : "transparent"} fillOpacity={0.3}
            stroke={clash.has(z.id) ? "#c0392b" : z.id === selected ? "#258f89" : "none"} strokeWidth={size / 5} style={{ cursor: "move" }}
            onPointerDown={(e) => start(e, z, "move")} {...events} />
          {z.id === selected && (
            <rect data-corner x={z.x + z.width - size / 2} y={z.z + z.length - size / 2} width={size} height={size} fill="#258f89" style={{ cursor: "nwse-resize" }}
              onPointerDown={(e) => start(e, z, "size")} {...events} />
          )}
        </g>
      ))}
    </g>
  );
}
