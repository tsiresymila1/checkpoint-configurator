import { buildingResult, type Building, type Zone } from "@/warehouse-study";
import { DOOR, doorsOf } from "./domain/doors";
import { OUTSIDE, type PlanDrawing } from "./domain/plan";

const n = (v: number, digits = 1) => v.toLocaleString("en-CA", { maximumFractionDigits: digits });

/** What makes the 2D plan a drawing of the building: its walls, its grid, its units, its doors at their places and its sizes. */
export default function PlanMarks({ building: b, zones, doors, racks, drawing }: { building: Building; zones?: Zone[]; doors: number; racks: boolean; drawing?: PlanDrawing }) {
  const places = doorsOf(b, zones, doors, drawing), most = Math.max(b.width, b.length), text = most / 60, g = buildingResult(b),
    // Large enough to be seen in a large building; at their real size once there are racks to compare them with.
    wide = Math.max(b.columnWidth, most / 240), deep = Math.max(b.columnDepth, most / 240),
    own = drawing && Math.abs(drawing.width - b.width) < 1 ? drawing : undefined,
    outside = (zones ?? []).filter((z) => z.name === OUTSIDE),
    cut = (x: number, z: number) => outside.some((o) => x > o.x - 1 && x < o.x + o.width + 1 && z > o.z - 1 && z < o.z + o.length + 1);
  return (
    <g className="wl-plan-marks" pointerEvents="none">
      {!racks && <g className="wl-plan-grid">
        {g.linesY.map((x) => <line key={`x${x}`} x1={x} x2={x} y1={0} y2={b.length} />)}
        {g.linesX.map((z) => <line key={`z${z}`} x1={0} x2={b.width} y1={z} y2={z} />)}
        {g.columns.filter((c) => !cut(c.x, c.z)).map((c) => <rect key={`${c.x} ${c.z}`} x={c.x - wide / 2} y={c.z - deep / 2} width={wide} height={deep} />)}
      </g>}
      {own?.units.map((u) => (
        <g key={u.name}>
          <rect className="wl-plan-unit" x={u.x} y={u.z} width={u.width} height={u.length} />
          {!racks && <text className="wl-plan-name" x={u.x + u.width / 2} y={u.z + u.length / 2} fontSize={text * 1.3} textAnchor="middle">{u.name}{u.sqft && <tspan x={u.x + u.width / 2} dy={text * 1.4} fontSize={text}>{n(u.sqft, 0)} sqft</tspan>}</text>}
        </g>
      ))}
      <rect className="wl-plan-walls" width={b.width} height={b.length} />
      {outside.map((o) => <rect key={o.id} className="wl-plan-outside" x={o.x} y={o.z} width={o.width} height={o.length} />)}
      {places.map((x, i) => (
        <g key={x}>
          <rect className="wl-plan-door" x={x - DOOR.width / 2} y={-text * 0.45} width={DOOR.width} height={text * 0.45} />
          {(i === 0 || (i + 1) % (places.length > 30 ? 10 : 5) === 0) && <text x={x} y={-text * 0.75} fontSize={text * 0.7} textAnchor="middle">{i + 1}</text>}
        </g>
      ))}
      {own?.driveIns.map((x) => (
        <g key={x}>
          <rect className="wl-plan-drive" x={x - 7} y={-text * 0.9} width={14} height={text * 0.9} />
          <title>Drive-in door</title>
        </g>
      ))}
      <text x={b.width / 2} y={b.length + text * 1.4} fontSize={text} textAnchor="middle">{n(b.width)} ft</text>
      <text x={-text * 0.6} y={b.length / 2} fontSize={text} textAnchor="middle" transform={`rotate(-90 ${-text * 0.6} ${b.length / 2})`}>{n(b.length)} ft</text>
    </g>
  );
}
