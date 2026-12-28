import { autoRows, sideGaps } from "../../warehouse-design.ts";
import { rowName, rowSpec, rowsKey, trucks, type RackRow, type Study } from "../../warehouse-study.ts";

const shape = (rows: RackRow[]) => JSON.stringify(rows.map(({ id: _, ...r }) => r));

/** Whether a person has changed the rows, or added a tunnel, since they were drawn. */
export function rowsEdited(s: Study): boolean {
  if (!s.rows || s.rowsKey !== rowsKey(s)) return false;
  return !!s.tunnels?.length || shape(s.rows) !== shape(autoRows(s));
}
export function withoutRows(s: Study): Study {
  const { rows: _r, rowsKey: _k, tunnels: _t, ...rest } = s;
  return rest;
}

/** Less than this between two rows is a flue, back to back: nobody drives there (ft). */
const FLUE = 3;
/** The aisles too narrow for the truck, one message for each. */
export function narrowAisles(s: Study): string[] {
  const truck = trucks.find((t) => t.id === s.truck)!,
    rows = s.rows ?? [],
    out: string[] = [];
  if (s.aisle && s.aisle < truck.aisle) out.push(`The aisles are ${s.aisle} ft wide.`);
  if (s.rowsKey !== rowsKey(s)) return out;
  rows.forEach((row, i) => {
    const { right } = sideGaps(s, row),
      other = rows.findIndex((r) => r.id === right.id),
      // Between the loads, which stick out of the frames.
      gap = right.gap - 2 * rowSpec(s, row.productId).overhang;
    if (other >= 0 && gap > FLUE && gap < Math.min(truck.aisle, s.aisle ?? Infinity) - 0.05) out.push(`${rowName(rows, i)} and ${rowName(rows, other)} are ${gap.toFixed(1)} ft apart.`);
  });
  return out;
}
