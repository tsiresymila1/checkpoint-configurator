import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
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
  const [at, setAt] = useState<{ x: number; z: number } | null>(null);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const move = (e: PointerEvent) => setAt(pointIn(el, e)), leave = () => setAt(null);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  }, [svg]);
  const tape = design.tape?.points ?? [];
  // The second end follows the pointer until it is clicked. A click near a corner of a row or of the floor takes it.
  const end = tape.length === 2 ? tape[1] : tape.length === 1 ? at : null;
  const corners = () => [
    ...rows.flatMap((r) => { const w = rowSpec(study, r.productId).width; return [r.x, r.x + w].flatMap((x) => [{ x, z: r.z0 }, { x, z: r.z1 }]); }),
    ...[0, b.width].flatMap((x) => [{ x, z: 0 }, { x, z: b.length }]),
  ];
  const snapped = (p: { x: number; z: number }) => corners().find((c) => Math.hypot(c.x - p.x, c.z - p.z) < handle) ?? p;
  const feet = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 1 });
  const label = { fontSize: handle * 1.6, fill: "#10242b", stroke: "#fff", strokeWidth: handle * 0.35, paintOrder: "stroke" as const };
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
              onPointerDown={(e) => { e.stopPropagation(); gesture.row("move", row, e, true); }}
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
            <title>Tunnel · {Math.round((r.x1 - r.x0) * 12)} × {Math.round((r.z1 - r.z0) * 12)} in</title>
          </rect>
        );
      })}
      {lone && loneBays.map((bay) => {
        const on = design.bay?.rowId === lone.id && Math.abs(design.bay.z0 - bay.z) < 0.01;
        return (
          <g key={bay.z}>
            {on && <rect x={bay.x} y={bay.z} width={bay.width} height={bay.depth} fill={AMBER} fillOpacity={0.4} stroke="#a85a00" strokeWidth={0.5} pointerEvents="none" />}
          <circle cx={bay.x + bay.width / 2} cy={bay.z + bay.depth / 2} r={Math.min(handle * 0.55, bay.depth * 0.25) * (on ? 1.3 : 1)} fill={on ? AMBER : YELLOW} stroke="#7a5b00" strokeWidth={0.15}
            style={{ cursor: "pointer" }} onPointerDown={(e) => { e.stopPropagation(); gesture.bay({ rowId: lone.id, z0: bay.z, z1: bay.z + bay.depth }); }}
            onContextMenu={(e) => gesture.menu(e, { rowId: lone.id, bay: { rowId: lone.id, z0: bay.z, z1: bay.z + bay.depth } })} />
          </g>
        );
      })}
      {/* A tool in use takes the whole floor: nothing under it is picked or moved. */}
      {design.place && (
        <g>
          <rect x={-5000} y={-5000} width={10000} height={10000} fill="transparent" style={{ cursor: "crosshair" }}
            onPointerMove={(e) => design.place?.onMove(toPoint(e.nativeEvent))}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              const p = toPoint(e.nativeEvent);
              if (p) design.place?.onPoint(p);
            }}
          />
          {design.place.preview?.rect && (() => {
            const r = design.place.preview.rect, color = design.place.preview.ok ? TEAL : RED;
            return <rect pointerEvents="none" x={r.x0} y={r.z0} width={r.x1 - r.x0} height={r.z1 - r.z0} fill={color} fillOpacity={0.45} stroke={color} strokeWidth={0.5} />;
          })()}
        </g>
      )}
      {design.tape && (
        <rect x={-5000} y={-5000} width={10000} height={10000} fill="transparent" style={{ cursor: "crosshair" }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            const p = toPoint(e.nativeEvent);
            if (p) design.tape?.onPoint(snapped(p));
          }}
        />
      )}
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
        {tape.map((p, i) => <circle key={i} cx={p.x} cy={p.z} r={handle * 0.45} fill={RED} />)}
        {tape[0] && end && (
          <>
            <line x1={tape[0].x} y1={tape[0].z} x2={end.x} y2={end.z} stroke={RED} strokeWidth={0.6} strokeDasharray="2 1" />
            <text x={(tape[0].x + end.x) / 2} y={(tape[0].z + end.z) / 2 - handle} textAnchor="middle" {...label}>
              {feet(Math.hypot(end.x - tape[0].x, end.z - tape[0].z))} ft (X {feet(Math.abs(end.x - tape[0].x))}, Y {feet(Math.abs(end.z - tape[0].z))})
            </text>
          </>
        )}
        {at && <text x={at.x + (at.x > b.width / 2 ? -handle : handle)} y={at.z - handle * 0.8} textAnchor={at.x > b.width / 2 ? "end" : "start"} {...label}>X {feet(at.x)} · Y {feet(at.z)} ft</text>}
        {rect && <rect x={Math.min(rect.x0, rect.x1)} y={Math.min(rect.z0, rect.z1)} width={Math.abs(rect.x1 - rect.x0)} height={Math.abs(rect.z1 - rect.z0)} fill={TEAL} fillOpacity={0.08} stroke={TEAL} strokeWidth={0.5} strokeDasharray="2 1" />}
        {design.block?.preview.map((row) => (
          <rect key={row.id} x={row.x} y={row.z0} width={rowSpec(study, row.productId).width} height={row.z1 - row.z0} fill={AMBER} fillOpacity={0.45} stroke="#a85a00" strokeWidth={0.4} />
        ))}
      </g>
    </g>
  );
}
