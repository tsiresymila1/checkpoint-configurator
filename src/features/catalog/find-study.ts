import type { Answers } from "./fit/engine.ts";

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const FEET = 0.3048;

/** What the warehouse study of a project already says that the questions ask: the clear height of the building, the
 *  shifts and the pallets in and out per hour (the busiest shift). Only what is known is proposed. */
export function answersFromStudy(study: any): { patch: Answers; lines: string[] } {
  const patch: Answers = {};
  const lines: string[] = [];
  if (study?.version !== 1) return { patch, lines };
  const height = Number(study.building?.height);
  if (height > 0) {
    // Kept in metres for the rules (to the centimetre: the feet typed in the study come back as they were).
    patch.H = clamp(Math.round(height * FEET * 100) / 100, 4, 45);
    lines.push(`Clear height ${height} ft from the warehouse study`);
  }
  const shifts = (Array.isArray(study.shifts) ? study.shifts : []).filter((s: any) => Number(s?.hours) > 0);
  if (shifts.length) {
    patch.shifts = clamp(shifts.length, 1, 3);
    const perHour = (field: "inbound" | "outbound") => Math.max(...shifts.map((s: any) => (Number(s[field]) || 0) / Number(s.hours)));
    patch.pIn = clamp(Math.round(perHour("inbound")), 0, 500);
    patch.pOut = clamp(Math.round(perHour("outbound")), 0, 500);
    lines.push(`${shifts.length} ${shifts.length === 1 ? "shift" : "shifts"}, up to ${patch.pIn} pallets/h in and ${patch.pOut} out (busiest shift of the study)`);
  }
  return { patch, lines };
}
