import { buildingResult, type Building, type Study } from "../../warehouse-study.ts";
import { mostPositions } from "./applications.ts";
import { rules } from "./rules.ts";
import type { Proposal } from "./types.ts";

type Grid = Pick<Building, "spacingX" | "spacingY">;
/** Closer columns than this cost too much steel to be worth proposing (ft). */
const LEAST = 25;
/** A few spacings tried on each side, so the screen never waits. */
const TRIES = 8;

function spacings(length: number): number[] {
  const all: number[] = [];
  for (let bays = Math.max(1, Math.ceil(length / rules.gridMost.value)); length / bays >= LEAST; bays++) all.push(Math.floor((length / bays) * 1e6) / 1e6);
  const step = Math.max(1, all.length / TRIES);
  return Array.from({ length: Math.min(TRIES, all.length) }, (_, i) => all[Math.floor(i * step)]);
}

/** The grid of a new building that stores the most with the system chosen, within the economical limits; or why none is proposed. */
export function betterGrid(s: Study): Proposal<Grid> | string {
  const b = s.building,
    real = buildingResult(b),
    usual = rules.gridSpacing.value + 1e-6,
    now = mostPositions(s);
  let best: Grid = { spacingX: real.spacingX, spacingY: real.spacingY },
    most = now;
  const attempt = (grid: Grid) => {
    // One side of a bay may go up to the most; the other stays at the usual spacing.
    if (Math.min(grid.spacingX, grid.spacingY) > usual) return;
    const got = mostPositions({ ...s, building: { ...b, ...grid } });
    if (got > most) { most = got; best = grid; }
  };
  const along = spacings(b.length),
    short = along.find((x) => x <= usual) ?? real.spacingX;
  for (const spacingY of spacings(b.width)) attempt({ spacingX: spacingY > usual ? Math.min(short, real.spacingX) : real.spacingX, spacingY });
  const across = best.spacingY;
  for (const spacingX of along) attempt({ spacingX, spacingY: across });
  const n = (v: number) => v.toLocaleString("en-CA");
  if (most < now * 1.02) return `No better grid found within ${rules.gridSpacing.value} × ${rules.gridMost.value} ft: this one holds ${n(now)} positions.`;
  return { values: best, reason: `Up to ${n(most)} positions, against ${n(now)} with the current grid: the columns stand in the racks and not in the aisles. The builder confirms the cost.`, missing: [] };
}
