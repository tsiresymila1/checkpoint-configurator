import type { Building, Zone } from "../../warehouse-study.ts";

export const DOOR = { width: 9, height: 10, pitch: 13 };

/** Where the doors stand on the front wall: evenly over the staging area, as many as fit. */
export function doorPlaces(b: Building, asked: number, from = 0, to = b.width): number[] {
  const room = to - from,
    count = Math.min(asked, Math.max(0, Math.floor((room - 2) / DOOR.pitch)));
  return Array.from({ length: count }, (_, i) => from + (room * (i + 0.5)) / count);
}
/** The same, in front of the staging area when there is one. */
export function doorsOf(b: Building, zones: Zone[] | undefined, asked: number) {
  const staging = zones?.find((z) => z.kind === "staging" && z.z < 1);
  return doorPlaces(b, asked, staging?.x, staging ? staging.x + staging.width : undefined);
}
