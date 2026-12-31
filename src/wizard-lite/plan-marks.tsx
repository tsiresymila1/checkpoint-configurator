import { buildingResult, type Building, type Zone } from "@/warehouse-study";
import { DOOR, doorsOf } from "./domain/doors";

const n = (v: number) => v.toLocaleString("en-CA", { maximumFractionDigits: 1 });

/** What makes the 2D plan a drawing of the building: its walls, its dock doors on the front wall and its two sizes. */
export default function PlanMarks({ building: b, zones, doors, racks }: { building: Building; zones?: Zone[]; doors: number; racks: boolean }) {
  const places = doorsOf(b, zones, doors), most = Math.max(b.width, b.length), text = most / 60, g = buildingResult(b),
    // Large enough to be seen in a large building; at their real size once there are racks to compare them with.
    wide = Math.max(b.columnWidth, most / 240), deep = Math.max(b.columnDepth, most / 240);
  return (
    <g className="wl-plan-marks" pointerEvents="none">
      {!racks && <g className="wl-plan-grid">
        {g.linesY.map((x) => <line key={`x${x}`} x1={x} x2={x} y1={0} y2={b.length} />)}
        {g.linesX.map((z) => <line key={`z${z}`} x1={0} x2={b.width} y1={z} y2={z} />)}
        {g.columns.map((c) => <rect key={`${c.x} ${c.z}`} x={c.x - wide / 2} y={c.z - deep / 2} width={wide} height={deep} />)}
      </g>}
      <rect className="wl-plan-walls" width={b.width} height={b.length} />
      {places.map((x, i) => (
        <g key={x}>
          <rect className="wl-plan-door" x={x - DOOR.width / 2} y={-text * 0.45} width={DOOR.width} height={text * 0.45} />
          {(i === 0 || (i + 1) % (places.length > 30 ? 10 : 5) === 0) && <text x={x} y={-text * 0.75} fontSize={text * 0.7} textAnchor="middle">{i + 1}</text>}
        </g>
      ))}
      <text x={b.width / 2} y={b.length + text * 1.4} fontSize={text} textAnchor="middle">{n(b.width)} ft</text>
      <text x={-text * 0.6} y={b.length / 2} fontSize={text} textAnchor="middle" transform={`rotate(-90 ${-text * 0.6} ${b.length / 2})`}>{n(b.length)} ft</text>
    </g>
  );
}
