import { autoRows } from "../../warehouse-design.ts";
import { layout, rowConflicts, rowsKey, truckOf, type RackRow, type Study } from "../../warehouse-study.ts";
import { narrowAisles } from "./rows.ts";
import type { Proposal } from "./types.ts";

/** The rows are tried every so many feet from the wall, so that the columns fall in the racks and not in the aisles. */
const STEP = 2, FARTHEST = 24;

/** The same floor seen from its side: length for width, and every distance with it. */
function turnedFloor(s: Study): Study {
  const b = s.building;
  return {
    ...s,
    building: {
      ...b, length: b.width, width: b.length, spacingX: b.spacingY, spacingY: b.spacingX, gridX: b.gridY, gridY: b.gridX, columnWidth: b.columnDepth, columnDepth: b.columnWidth,
      // Rows across the building start an aisle away from a side wall: the trucks go from one aisle to the next there.
      front: Math.max(b.left, truckOf(s).aisle), back: b.right, left: b.front, right: b.back,
    },
    zones: s.zones?.map((z) => ({ ...z, x: z.z, z: z.x, width: z.length, length: z.width })),
  };
}

const placed = (s: Study) => layout(s).allocations.reduce((n, a) => n + a.allocated, 0);
export const withTheseRows = (s: Study, rows: RackRow[]): Study => ({ ...s, rows, rowsKey: rowsKey(s) });

/** Other rows for a building whose columns cannot move: started farther from the wall, or turned a quarter round. Only rows that store more
 *  of what is asked are proposed, counted by the same rules as every layout; otherwise the answer says why there are none. */
export function betterRows(s: Study): Proposal<RackRow[]> | string {
  const asked = s.products.reduce((n, p) => n + p.demand, 0), now = placed(s), n = (v: number) => v.toLocaleString("en-CA");
  if (now >= asked) return `The rows already hold the ${n(asked)} positions asked.`;
  let best: { rows: RackRow[]; most: number; turned: boolean; from: number } | undefined;
  for (const turned of [false, true]) {
    const floor = turned ? turnedFloor(s) : s;
    for (let from = 0; from <= FARTHEST; from += STEP) {
      const rows = autoRows({ ...floor, building: { ...floor.building, left: floor.building.left + from } }).map((r) => (turned ? { ...r, turned } : r)),
        next = withTheseRows(s, rows), most = placed(next);
      if (most > (best?.most ?? now) && !rowConflicts(next).size && !narrowAisles(next).length) best = { rows, most, turned, from };
    }
  }
  if (!best || best.most < now * 1.01) return `No other rows found that hold more: these place ${n(now)} of the ${n(asked)} positions asked. Another system or truck may.`;
  const how = best.turned ? "The rows run across the building, with an aisle along the side wall" : `The rows start ${best.from} ft farther from the wall`;
  return { values: best.rows, reason: `${n(best.most)} positions placed of the ${n(asked)} asked, against ${n(now)} now. ${how}. The columns do not move.`, missing: [] };
}
