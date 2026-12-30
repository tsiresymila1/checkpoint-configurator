import { withRows } from "../../warehouse-design.ts";
import { rowsKey, type RackRow, type Study } from "../../warehouse-study.ts";

/** WH Wizard keeps at most this much of one study. */
const MOST = 20_000;
/** Short enough to keep, close enough for the last bay of a row to stay. */
const short = (v: number) => Number(v.toFixed(8));
const light = (r: RackRow, i: number): RackRow => ({ ...r, id: `r${i + 1}`, x: short(r.x), z0: short(r.z0), z1: short(r.z1), ...(r.gaps ? { gaps: r.gaps.map((g) => ({ ...g, z0: short(g.z0), z1: short(g.z1) })) } : {}) });

/** A Lite study as WH Wizard keeps one. It knows no areas and no aisle of its own: the areas become floor kept free of racking, and the rows
 *  are written as they are drawn here. */
export function toWizard(s: Study): Study {
  const { zones = [], aisle: _a, paired: _p, rowsKey: _k, ...rest } = withRows(s),
    study: Study = {
      ...rest,
      rows: rest.rows!.map(light),
      tunnels: [...(rest.tunnels ?? []), ...zones.map((z, i) => ({ id: `area-${i + 1}`, x: z.x, z: z.z, length: z.width, width: z.length, dir: "x" as const }))],
    };
  const next = { ...study, rowsKey: rowsKey(study) };
  // The server counts a space after each comma and colon.
  if (JSON.stringify(next, null, 1).replace(/\n\s*/g, " ").length > MOST) throw new Error("This study has too many rows for WH Wizard.");
  return next;
}
