import { useMemo, useRef, type RefObject } from "react";
import { layout, rowConflicts, rowSpec, tunnelRect, type Study } from "./warehouse-study";
import { GUARD_DRAG, useRowDrag, type Design, type Measure } from "./warehouse-drag";

const TEAL = "#258f89";
const RED = "#c0392b";
const YELLOW = "#f5c518";
const AMBER = "#e8890c";

const pointIn = (el: SVGSVGElement | null, event: { clientX: number; clientY: number }) => {
  const ctm = el?.getScreenCTM();
  if (!el || !ctm) return null;
  const pt = el.createSVGPoint();
  pt.x = event.clientX;
  pt.y = event.clientY;
  const p = pt.matrixTransform(ctm.inverse());
  return { x: p.x, z: p.y };
};

/** Picking two points of a known distance: the whole floor takes the clicks while it is on. */
export function MeasureLayer({ measure, size, svg }: { measure: Measure; size: number; svg: RefObject<SVGSVGElement | null> }) {
  return (
    <g>
      <rect x={-5000} y={-5000} width={10000} height={10000} fill="transparent" style={{ cursor: "crosshair" }}
        onPointerDown={(e) => {
          e.stopPropagation();
          const p = e.button === 0 && pointIn(svg.current, e);
          if (p) measure.onPoint(p);
        }}
      />
      <g pointerEvents="none">
        {measure.points.map((p, i, all) => (
          <g key={i}>
            <circle cx={p.x} cy={p.z} r={size / 220} fill={RED} />
            {i === 1 && <line x1={all[0].x} y1={all[0].z} x2={p.x} y2={p.z} stroke={RED} strokeWidth={0.5} strokeDasharray="2 1" />}
          </g>
        ))}
      </g>
    </g>
  );
}

/** The 2D plan's side of the design mode: the same rows, yellow bay nodes and tunnels as in 3D, with the same gestures. */
export default function PlanEditor({ study, design, svg }: { study: Study; design: Design; svg: RefObject<SVGSVGElement | null> }) {
  const rows = study.rows ?? [];
  const conflicts = useMemo(() => rowConflicts(study), [study]);
  const result = useMemo(() => layout(study), [study]);
  const b = study.building,
    handle = Math.max(1.4, Math.max(b.width, b.length) / 110);
  const toPoint = (event: PointerEvent) => pointIn(svg.current, event);
  const gesture = useRowDrag(study, design, toPoint, (on) => { if (svg.current) svg.current.style.cursor = on ? "grabbing" : ""; });
  const corner = useRef<{ x: number; z: number } | null>(null);
  const stretch = (e: React.PointerEvent) => {
    const a = corner.current, p = a && toPoint(e.nativeEvent);
    if (a && p) design.block?.onRect({ x0: a.x, z0: a.z, x1: p.x, z1: p.z });
  };
  const rect = design.block?.rect;
  const lone = design.selectedIds.length === 1 ? rows.find((r) => r.id === design.selectedIds[0]) : undefined;
  const loneBays = lone ? result.bays.filter((x) => x.row === rows.indexOf(lone) + 1) : [];
  return (
    <g className="plan-editor">
      <rect x={0} y={0} width={b.width} height={b.length} fill="transparent" onPointerDown={() => { design.onSelect([]); design.onTunnel(null); design.onBay(null); }} />
      {rows.map((row) => {
        const w = rowSpec(study, row.productId).width,
          selected = design.selectedIds.includes(row.id) && design.bay?.rowId !== row.id,
          bad = conflicts.has(row.id);
        return (
          <g key={row.id}>
            <rect
              x={row.x} y={row.z0} width={w} height={row.z1 - row.z0}
              fill={bad ? RED : TEAL} fillOpacity={bad ? 0.35 : selected ? 0.25 : 0}
              stroke={bad ? RED : selected ? TEAL : "none"} strokeWidth={0.5}
              style={{ cursor: "grab" }}
              onPointerDown={(e) => { e.stopPropagation(); gesture.row("move", row, e); }}
              onContextMenu={(e) => gesture.menu(e, { rowId: row.id })}
              onDragOver={(e) => { if (e.dataTransfer.types.includes(GUARD_DRAG)) e.preventDefault(); }}
              onDrop={(e) => { if (e.dataTransfer.types.includes(GUARD_DRAG)) { e.preventDefault(); design.onGuard(row.id); } }}
            />
            {selected && design.selectedIds.length === 1 &&
              ([["start", row.z0 - handle], ["end", row.z1]] as const).map(([end, y]) => (
                <rect key={end} x={row.x - handle * 0.4} y={y} width={w + handle * 0.8} height={handle} fill={TEAL} style={{ cursor: "ns-resize" }}
                  onPointerDown={(e) => { e.stopPropagation(); gesture.row(end, row, e); }} />
              ))}
          </g>
        );
      })}
      {(study.tunnels ?? []).map((t) => {
        const r = tunnelRect(t), on = design.tunnelId === t.id;
        return (
          <rect key={t.id} x={r.x0} y={r.z0} width={r.x1 - r.x0} height={r.z1 - r.z0} fill={AMBER} fillOpacity={on ? 0.45 : 0.28}
            stroke={on ? "#a85a00" : AMBER} strokeWidth={0.5} strokeDasharray="2 1" style={{ cursor: "grab" }}
            onPointerDown={(e) => { e.stopPropagation(); gesture.tunnel(t, e); }} onContextMenu={(e) => gesture.menu(e, { tunnelId: t.id })}>
            <title>Tunnel · {Math.round(r.x1 - r.x0)} × {Math.round(r.z1 - r.z0)} ft</title>
          </rect>
        );
      })}
      {lone && loneBays.map((bay) => {
        const on = design.bay?.rowId === lone.id && Math.abs(design.bay.z0 - bay.z) < 0.01;
        return (
          <g key={bay.z}>
            {on && <rect x={bay.x} y={bay.z} width={bay.width} height={bay.depth} fill={AMBER} fillOpacity={0.4} stroke="#a85a00" strokeWidth={0.5} pointerEvents="none" />}
          <circle cx={bay.x + bay.width / 2} cy={bay.z + bay.depth / 2} r={handle * (on ? 0.8 : 0.55)} fill={on ? AMBER : YELLOW} stroke="#7a5b00" strokeWidth={0.15}
            style={{ cursor: "pointer" }} onPointerDown={(e) => { e.stopPropagation(); gesture.bay({ rowId: lone.id, z0: bay.z, z1: bay.z + bay.depth }); }}
            onContextMenu={(e) => gesture.menu(e, { rowId: lone.id, bay: { rowId: lone.id, z0: bay.z, z1: bay.z + bay.depth } })} />
          </g>
        );
      })}
      {/* A tool in use takes the whole floor: nothing under it is picked or moved. */}
      {design.block && (
        <rect x={-5000} y={-5000} width={10000} height={10000} fill="transparent" style={{ cursor: "crosshair" }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            const p = toPoint(e.nativeEvent);
            if (!p) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            corner.current = p;
          }}
          onPointerMove={stretch}
          onPointerUp={() => (corner.current = null)}
        />
      )}
      <g pointerEvents="none">
        {rect && <rect x={Math.min(rect.x0, rect.x1)} y={Math.min(rect.z0, rect.z1)} width={Math.abs(rect.x1 - rect.x0)} height={Math.abs(rect.z1 - rect.z0)} fill={TEAL} fillOpacity={0.08} stroke={TEAL} strokeWidth={0.5} strokeDasharray="2 1" />}
        {design.block?.preview.map((row) => (
          <rect key={row.id} x={row.x} y={row.z0} width={rowSpec(study, row.productId).width} height={row.z1 - row.z0} fill={AMBER} fillOpacity={0.45} stroke="#a85a00" strokeWidth={0.4} />
        ))}
      </g>
    </g>
  );
}
