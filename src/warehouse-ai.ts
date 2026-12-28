import { underlayLength, type Underlay } from "./warehouse-underlay.ts";
import type { Building, Study, Tunnel, Zone } from "./warehouse-study.ts";

/** What the AI read on a plan. Boxes are in thousandths of the picture. It is a proposal: nothing is
 *  changed until the user applies it. */
type Box = { x0: number; y0: number; x1: number; y1: number };
export type PlanFindings = {
  building: Box | null;
  width_ft: number | null;
  length_ft: number | null;
  clear_height_ft: number | null;
  column_spacing_x_ft: number | null;
  column_spacing_y_ft: number | null;
  zones: { kind: "office" | "dock" | "staging" | "obstacle"; label: string; box: Box }[];
  evidence: string[];
  questions: string[];
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** The building, the placed plan and the zones kept free of racking, from what was read. `width` and
 *  `length` are the size of the building in feet, as read or as the user corrected them. */
export function applyFindings(study: Study, plan: Underlay, found: PlanFindings, width: number, length: number) {
  const box = found.building ?? { x0: 0, y0: 0, x1: 1000, y1: 1000 },
    w = clamp(Math.round(width), 50, 1000),
    l = clamp(Math.round(length), 50, 1000),
    scaleX = w / (box.x1 - box.x0),
    scaleZ = l / (box.y1 - box.y0);
  // The plan keeps its proportions: one scale, taken from the width, with the building's corner at the origin.
  const planWidth = 1000 * scaleX,
    placed: Underlay = { ...plan, width: planWidth, x: 0, z: 0 };
  placed.x = -(box.x0 / 1000) * planWidth;
  placed.z = -(box.y0 / 1000) * underlayLength(placed);
  const building: Building = {
    ...study.building,
    width: w,
    length: l,
    ...(found.clear_height_ft ? { height: found.clear_height_ft } : {}),
    spacingX: Math.min(l, found.column_spacing_y_ft ?? study.building.spacingX),
    spacingY: Math.min(w, found.column_spacing_x_ft ?? study.building.spacingY),
  };
  const zones: Tunnel[] = found.zones.map((zone, i) => {
    const x0 = clamp((zone.box.x0 - box.x0) * scaleX, 0, w),
      x1 = clamp((zone.box.x1 - box.x0) * scaleX, 0, w),
      z0 = clamp((zone.box.y0 - box.y0) * scaleZ, 0, l),
      z1 = clamp((zone.box.y1 - box.y0) * scaleZ, 0, l);
    return { id: `ai-${i}-${Math.round(x0)}-${Math.round(z0)}`, x: x0, z: z0, length: x1 - x0, width: z1 - z0, dir: "x" as const };
  });
  // The same areas with what they are, for the screens that keep zones.
  const areas: Zone[] = zones.map((t, i) => {
    const { kind, label } = found.zones[i];
    return { id: t.id, kind: kind === "office" ? "office" : kind === "obstacle" ? "other" : "staging", name: label || kind, x: t.x, z: t.z, width: t.length, length: t.width };
  });
  const large = (n: { length: number; width: number }) => n.length >= 2 && n.width >= 2;
  return { building, plan: placed, zones: zones.filter(large), areas: areas.filter(large) };
}
