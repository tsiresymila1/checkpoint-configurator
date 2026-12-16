/** Choices that belong to engineering, taken here by rules of thumb until the engineering agent takes them. */

/** Top of the load over frame depth above which a single row must be tied across the aisle. */
export const TIE_RATIO = 6;
/** How far a cross tie passes over the load. */
export const TIE_CLEARANCE = 6;

export const tieRatio = (topOfLoad: number, depth: number) => topOfLoad / depth;

export function needsTie(config: { rowType: string; tie: string }, topOfLoad: number, depth: number): boolean {
  if (config.rowType === "b2b") return false;
  if (config.tie === "overhead") return true;
  return config.tie === "auto" && tieRatio(topOfLoad, depth) > TIE_RATIO;
}
