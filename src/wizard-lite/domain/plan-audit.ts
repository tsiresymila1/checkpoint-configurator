import type { PlanFindings, PlanSpace } from "../../warehouse-ai.ts";
import { fitBays } from "../../warehouse-study.ts";
import { spacesOf } from "./plan.ts";

export type PlanCheck = { what: string; result: "ok" | "corrected" | "doubt"; detail: string };
const n = (v: number) => v.toLocaleString("en-CA", { maximumFractionDigits: 1 });
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const placed = (s: PlanSpace, kind: "dock" | "drive_in") => sum((s.docks ?? []).filter((g) => g.kind === kind).map((g) => g.doors));

/** What can be checked by counting, whatever the AI says of its own work. */
export function audit(found: PlanFindings, page: { px: number; py: number }): PlanCheck[] {
  const all = spacesOf(found), list: PlanCheck[] = [],
    say = (what: string, ok: boolean, detail: string) => list.push({ what, result: ok ? "ok" : "doubt", detail });
  for (const s of all) {
    const name = s.name || "Building", w = s.width_ft, l = s.length_ft, b = s.building;
    if (!w || !l) say(`${name}: sizes`, false, "The width or the length was not found on the page.");
    else {
      if (s.area_sqft) say(`${name}: area`, Math.abs((w * l) / s.area_sqft - 1) <= 0.03, `${n(w)} × ${n(l)} ft makes ${n(Math.round(w * l))} sqft; ${n(s.area_sqft)} is written.`);
      if (b) {
        const drawn = ((b.x1 - b.x0) * page.px) / ((b.y1 - b.y0) * page.py);
        say(`${name}: outline`, Math.abs(Math.log(w / l / drawn)) <= 0.03, `The outline is ${drawn.toFixed(3)} wide for 1 high; its sizes make ${(w / l).toFixed(3)}.`);
      }
      for (const [bays, size, way] of [[s.bays_x_ft, w, "left to right"], [s.bays_y_ft, l, "top to bottom"]] as const)
        if (bays?.length || s.kind !== "unit") say(`${name}: columns ${way}`, !!bays?.length && !!fitBays(bays, size), bays?.length ? `${bays.length} bays make ${n(sum(bays))} ft of ${n(size)} ft.` : "The bays were not read.");
    }
    if (s.kind === "unit") continue;
    if (s.dock_doors != null) say(`${name}: dock doors`, placed(s, "dock") === s.dock_doors, `${placed(s, "dock")} placed, ${s.dock_doors} written.`);
    if (s.drive_in_doors != null) say(`${name}: drive-in doors`, placed(s, "drive_in") === s.drive_in_doors, `${placed(s, "drive_in")} placed, ${s.drive_in_doors} written.`);
    // The pitch of the doors of a row, against its length at the scale of the building.
    for (const g of s.docks ?? []) {
      const size = g.side === "left" || g.side === "right" ? l : w, span = b && (g.side === "left" || g.side === "right" ? b.y1 - b.y0 : b.x1 - b.x0);
      if (g.kind !== "dock" || g.doors < 3 || !size || !span) continue;
      const pitch = (((g.end - g.start) / span) * size) / g.doors;
      say(`${name}: row of ${g.doors} doors`, pitch >= 10 && pitch <= 20, `One door every ${n(pitch)} ft at the scale of the building.`);
    }
    const units = b ? all.filter((u) => u.kind === "unit" && u.building && u.building.x0 >= b.x0 - 8 && u.building.x1 <= b.x1 + 8 && u.building.y0 >= b.y0 - 8 && u.building.y1 <= b.y1 + 8) : [],
      areas = units.map((u) => u.area_sqft ?? 0);
    if (units.length && s.area_sqft && areas.every(Boolean)) say(`${name}: units`, Math.abs(sum(areas) / s.area_sqft - 1) <= 0.005, `Its ${units.length} units make ${n(sum(areas))} sqft; ${n(s.area_sqft)} is written for the building.`);
  }
  return list;
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const FEET = /^(\d{1,4})\s*['’]\s*-?\s*(\d{1,2})?/;

/** The texts of the page that the answer does not use, with their places: what may have been forgotten. */
export function unused(found: PlanFindings, words: string, most = 220): string[] {
  const said = plain(JSON.stringify(found)), numbers: number[] = [],
    collect = (v: unknown): void => { if (typeof v === "number") numbers.push(v); else if (v && typeof v === "object") Object.values(v).forEach(collect); },
    seen = new Set<string>(), out: string[] = [];
  collect(spacesOf(found).map((s) => [s.width_ft, s.length_ft, s.clear_height_ft, s.area_sqft, s.bays_x_ft, s.bays_y_ft, s.column_spacing_x_ft, s.column_spacing_y_ft]));
  const hasFeet = words.split("\n").some((line) => FEET.test(line.replace(/^\S+ /, "")));
  for (const line of words.split("\n")) {
    const text = line.replace(/^\S+ /, "").trim(), key = plain(text), feet = FEET.exec(text);
    if (key.length < 3 || seen.has(key) || /^[a-z]:\\/i.test(text)) continue;
    seen.add(key);
    // The metres beside the feet say the same thing.
    if (hasFeet && /^[\d.,]+\s*m$/i.test(text)) continue;
    if (feet) { const v = Number(feet[1]) + Number(feet[2] ?? 0) / 12; if (numbers.some((x) => Math.abs(x - v) < 0.03)) continue; }
    if (said.includes(key)) continue;
    out.push(line.slice(0, 200));
    if (out.length >= most) break;
  }
  return out;
}
