import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { layout, rowBox, rowConflicts, rowSpec, tunnelRect, type Study } from "./warehouse-study";
import { rowsInBox } from "./warehouse-design";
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
  // A rectangle dragged on the empty floor picks rows, as in AutoCAD: from the left the rows inside it, from the right every row it touches.
  const lasso = useRef<{ x: number; z: number; px: number; py: number; shift: boolean; on: boolean } | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; z0: number; x1: number; z1: number } | null>(null);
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
    ...rows.flatMap((r) => { const o = rowBox(r, rowSpec(study, r.productId).width); return [o.x0, o.x1].flatMap((x) => [{ x, z: o.z0 }, { x, z: o.z1 }]); }),
    ...[0, b.width].flatMap((x) => [{ x, z: 0 }, { x, z: b.length }]),
  ];
  const snapped = (p: { x: number; z: number }) => corners().find((c) => Math.hypot(c.x - p.x, c.z - p.z) < handle) ?? p;
  const feet = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 1 });
  const label = { fontSize: handle * 1.6, fill: "#10242b", stroke: "#fff", strokeWidth: handle * 0.35, paintOrder: "stroke" as const };
  const lone = design.selectedIds.length === 1 ? rows.find((r) => r.id === design.selectedIds[0]) : undefined;
  const loneBays = lone ? result.bays.filter((x) => x.row === rows.indexOf(lone) + 1) : [];
  return (
    <g className="plan-editor">
      <rect x={0} y={0} width={b.width} height={b.length} fill="transparent" data-testid="plan-floor" style={{ cursor: "crosshair" }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const p = toPoint(e.nativeEvent);
          if (!e.shiftKey) { design.onSelect([]); design.onTunnel(null); design.onBay(null); }
          if (p) {
            e.currentTarget.setPointerCapture(e.pointerId);
            lasso.current = { ...p, px: e.clientX, py: e.clientY, shift: e.shiftKey, on: false };
          }
        }}
        onPointerMove={(e) => {
          const a = lasso.current, p = a && toPoint(e.nativeEvent);
          if (!a || !p) return;
          if (!a.on && Math.hypot(e.clientX - a.px, e.clientY - a.py) < 4) return;
          a.on = true;
          setMarquee({ x0: a.x, z0: a.z, x1: p.x, z1: p.z });
        }}
        onPointerUp={(e) => {
          const a = lasso.current, p = a && toPoint(e.nativeEvent);
          lasso.current = null;
          setMarquee(null);
          if (!a?.on || !p) return;
          const ids = rowsInBox(study, { x0: a.x, z0: a.z, x1: p.x, z1: p.z });
          design.onSelect(a.shift ? [...new Set([...design.selectedIds, ...ids])] : ids);
        }}
        onPointerCancel={() => { lasso.current = null; setMarquee(null); }}
      />
      {rows.map((row) => {
        const o = rowBox(row, rowSpec(study, row.productId).width),
          selected = design.selectedIds.includes(row.id) && design.bay?.rowId !== row.id,
          bad = conflicts.has(row.id);
        return (
          <g key={row.id}>
            <rect
              x={o.x0} y={o.z0} width={o.x1 - o.x0} height={o.z1 - o.z0}
              fill={bad ? RED : TEAL} fillOpacity={bad ? 0.35 : selected ? 0.25 : 0}
              stroke={bad ? RED : selected ? TEAL : "#5f7d89"} strokeOpacity={bad || selected ? 1 : 0.75} strokeWidth={bad || selected ? 0.5 : 0.25}
              style={{ cursor: "grab" }}
              onPointerDown={(e) => { e.stopPropagation(); gesture.row("move", row, e, true); }}
              onContextMenu={(e) => gesture.menu(e, { rowId: row.id })}
              onDragOver={(e) => { if (e.dataTransfer.types.includes(GUARD_DRAG)) e.preventDefault(); }}
              onDrop={(e) => { if (e.dataTransfer.types.includes(GUARD_DRAG)) { e.preventDefault(); design.onGuard(row.id); } }}
            />
            {selected && design.selectedIds.length === 1 &&
              ([["start", (row.turned ? o.x0 : o.z0) - handle], ["end", row.turned ? o.x1 : o.z1]] as const).map(([end, at]) => (
                <rect key={end} data-testid={`end-${end}`}
                  {...(row.turned ? { x: at, y: o.z0 - handle * 0.4, width: handle, height: o.z1 - o.z0 + handle * 0.8 } : { x: o.x0 - handle * 0.4, y: at, width: o.x1 - o.x0 + handle * 0.8, height: handle })}
                  fill={TEAL} style={{ cursor: row.turned ? "ew-resize" : "ns-resize" }}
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
        // A bay is named by where it starts along its row; on the floor of a turned row that is its x.
        const start = bay.turned ? bay.x : bay.z, long = bay.turned ? bay.width : bay.depth,
          on = design.bay?.rowId === lone.id && Math.abs(design.bay.z0 - start) < 0.01;
        return (
          <g key={start}>
            {on && <rect x={bay.x} y={bay.z} width={bay.width} height={bay.depth} fill={AMBER} fillOpacity={0.4} stroke="#a85a00" strokeWidth={0.5} pointerEvents="none" />}
          <circle cx={bay.x + bay.width / 2} cy={bay.z + bay.depth / 2} r={Math.min(handle * 0.55, long * 0.25) * (on ? 1.3 : 1)} fill={on ? AMBER : YELLOW} stroke="#7a5b00" strokeWidth={0.15}
            style={{ cursor: "pointer" }} onPointerDown={(e) => { e.stopPropagation(); gesture.bay({ rowId: lone.id, z0: start, z1: start + long }); }}
            onContextMenu={(e) => gesture.menu(e, { rowId: lone.id, bay: { rowId: lone.id, z0: start, z1: start + long } })} />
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
        {rows.map((r, i) => { const o = rowBox(r, rowSpec(study, r.productId).width); return <text key={r.id} x={r.turned ? o.x0 + handle * 1.2 : (o.x0 + o.x1) / 2} y={r.turned ? (o.z0 + o.z1) / 2 + handle * 0.4 : o.z0 + handle * 1.4} textAnchor="middle" fontSize={handle * 1.1} fill="#10242b" fillOpacity={0.65}>{i + 1}</text>; })}
        {marquee && (
          <rect data-testid="marquee" x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.z0, marquee.z1)} width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.z1 - marquee.z0)}
            fill={marquee.x1 < marquee.x0 ? "#2e9d4f" : "#3a7bff"} fillOpacity={0.12} stroke={marquee.x1 < marquee.x0 ? "#2e9d4f" : "#3a7bff"} strokeWidth={0.4} strokeDasharray={marquee.x1 < marquee.x0 ? "2 1" : undefined} />
        )}
        {gesture.dragging() && design.guides?.map((g, i) => (
          <g key={i} data-testid="snap-guide">
            <line x1={g.x0} y1={g.z0} x2={g.x1} y2={g.z1} stroke="#d6249f" strokeWidth={0.5} strokeDasharray="2 1" />
            {g.label && <text x={(g.x0 + g.x1) / 2} y={(g.z0 + g.z1) / 2 - handle * 0.4} textAnchor="middle" {...label}>{g.label}</text>}
          </g>
        ))}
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
