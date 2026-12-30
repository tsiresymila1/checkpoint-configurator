import { MOST_FEET, type Building } from "../../warehouse-study.ts";
import { rules } from "./rules.ts";
import type { Industry, Proposal } from "./types.ts";

export const SIZE = { least: 50, most: MOST_FEET };
const clamp = (n: number) => Math.min(SIZE.most, Math.max(SIZE.least, n));
/** Never a hair over the exact share, or the last bay of the grid would be lost. */
const share = (length: number, bays: number) => Math.floor((length / bays) * 1e6) / 1e6;

/** A length and a width for an area, the width in whole column bays. */
export function sizeFromArea(area: number): { length: number; width: number } {
  const step = rules.gridSpacing.value,
    width = clamp(Math.max(1, Math.round(Math.sqrt(area / rules.shape.value) / step)) * step);
  return { width, length: clamp(Math.round(area / width)) };
}

/** Equal bays close to the economical spacing: never both sides over it, never one over the most. */
export function proposeGrid(b: Pick<Building, "length" | "width">): Proposal<Pick<Building, "spacingX" | "spacingY">> {
  const usual = rules.gridSpacing.value,
    most = rules.gridMost.value;
  let along = Math.max(1, Math.round(b.length / usual)),
    across = Math.max(1, Math.round(b.width / usual));
  while (b.length / along > most) along++;
  while (b.width / across > most) across++;
  if (b.length / along > usual && b.width / across > usual) b.length / along < b.width / across ? along++ : across++;
  const values = { spacingX: share(b.length, along), spacingY: share(b.width, across) };
  return {
    values,
    reason: `${values.spacingY.toFixed(1)} × ${values.spacingX.toFixed(1)} ft between columns. Around ${usual} × ${usual} ft, and no more than ${usual} × ${most} ft, is usually the most economical to build.`,
    missing: [],
  };
}

/** Undefined when Checkpoint has given no rule for the industry: nothing is made up. */
export function proposeClearances(industry: Industry): Proposal<Pick<Building, "front" | "back" | "left" | "right">> | undefined {
  if (industry !== "food") return undefined;
  const c = rules.foodClearance.value;
  return {
    values: { front: c, back: c, left: c, right: c },
    reason: `${c * 12} in kept free along every wall, as usual for food. Confirm it with the customer and the local code.`,
    missing: [],
  };
}
