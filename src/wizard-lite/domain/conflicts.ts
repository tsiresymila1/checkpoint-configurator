import { buildingResult, layout, rowConflicts, rowsKey, type Building, type Study } from "../../warehouse-study.ts";

export type Conflicts = {
  /** The columns that stand where a rack would be. */
  columns: { x: number; z: number }[];
  /** The positions the same rows would hold more without them. */
  lost: number;
  /** The rows over a wall or over another row, one message for each. */
  rows: string[];
};

/** Every bay of the rows as drawn, filled: what is asked does not limit the count. */
function filled(s: Study, building: Building) {
  const next = { ...s, building, products: s.products.map((p) => ({ ...p, demand: 1_000_000 })) };
  return layout({ ...next, rowsKey: rowsKey(next) });
}

/** What the columns take from the rows as they are drawn. The positions counted everywhere else are already without them. */
export function conflicts(s: Study): Conflicts {
  if (!s.rows || s.rowsKey !== rowsKey(s)) return { columns: [], lost: 0, rows: [] };
  const b = s.building,
    // A clearance this far below zero lets nothing touch a column.
    free = filled(s, { ...b, columnGap: -1e6 }),
    hx = b.columnWidth / 2 + b.columnGap,
    hz = b.columnDepth / 2 + b.columnGap,
    columns = buildingResult(b).columns.filter((c) => free.bays.some((bay) => bay.x < c.x + hx - 1e-6 && bay.x + bay.width > c.x - hx + 1e-6 && bay.z < c.z + hz - 1e-6 && bay.z + bay.depth > c.z - hz + 1e-6));
  return { columns, lost: Math.max(0, free.capacity - filled(s, b).capacity), rows: [...new Set(rowConflicts(s).values())] };
}

export function conflictWords({ columns, lost }: Conflicts): string {
  const n = (v: number) => v.toLocaleString("en-CA");
  if (!columns.length) return "No column stands in the rows.";
  return `${n(columns.length)} ${columns.length > 1 ? "columns stand" : "column stands"} in the rows: ${lost ? `${n(lost)} ${lost > 1 ? "positions" : "position"} lost` : "no position lost"}.`;
}
