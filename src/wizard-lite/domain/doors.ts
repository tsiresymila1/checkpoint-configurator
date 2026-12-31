import type { Building, Zone } from "../../warehouse-study.ts";
import type { PlanDrawing } from "./plan.ts";

export const DOOR = { width: 9, height: 10, pitch: 13 };

/** Where the doors stand on the front wall: evenly over the staging area, as many as fit. */
export function doorPlaces(b: Building, asked: number, from = 0, to = b.width): number[] {
  const room = to - from,
    count = Math.min(asked, Math.max(0, Math.floor((room - 2) / DOOR.pitch)));
  return Array.from({ length: count }, (_, i) => from + (room * (i + 0.5)) / count);
}
/** Where the doors are: as on the plan that was read, while the building and their number are still its own; or else
 *  evenly in front of the staging area. */
export function doorsOf(b: Building, zones: Zone[] | undefined, asked: number, plan?: PlanDrawing) {
  if (plan?.doors.length && plan.doors.length === asked && Math.abs(plan.width - b.width) < 1) return plan.doors;
  const staging = zones?.find((z) => z.kind === "staging" && z.z < 2);
  return doorPlaces(b, asked, staging?.x, staging ? staging.x + staging.width : undefined);
}
