import type { Building } from "@/warehouse-study";
import type { Conflicts } from "./domain/conflicts";

/** The columns that take the place of a rack, in red on the plan, with the clearance kept around them. */
export default function ConflictMarks({ columns, building: b }: { columns: Conflicts["columns"]; building: Building }) {
  return (
    <g className="wl-conflict-marks" pointerEvents="none">
      {columns.map((c) => (
        <g key={`${c.x} ${c.z}`}>
          <circle cx={c.x} cy={c.z} r={Math.max(b.columnWidth, b.columnDepth) / 2 + b.columnGap + 1.5} fill="#d92d20" fillOpacity={0.28} />
          <rect x={c.x - b.columnWidth / 2} y={c.z - b.columnDepth / 2} width={b.columnWidth} height={b.columnDepth} fill="#d92d20" />
        </g>
      ))}
    </g>
  );
}
