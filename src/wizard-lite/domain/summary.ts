import type { ProjectWrite, Summary } from "../api";
import type { Saved } from "./types.ts";
import { verdict } from "./verdict.ts";

export function summary(s: Saved): Summary {
  const { study, lite } = s, b = study.building, v = verdict(study, lite, []);
  return {
    sqft: Math.round(b.length * b.width), positions: v.possible, asked: Math.round(v.asked), verdict: v.kind, width: b.width, length: b.length,
    zones: (study.zones ?? []).slice(0, 60).map((z) => [z.kind, z.x, z.z, z.width, z.length]),
  };
}
export const written = (state: Saved, titles: { customer: string; location: string }): ProjectWrite => ({ name: state.name.trim() || "Untitled project", customer: titles.customer, location: titles.location, state, summary: summary(state) });
