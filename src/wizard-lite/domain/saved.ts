import { newBudget } from "../../warehouse-budget.ts";
import { newStudy, product, type Study } from "../../warehouse-study.ts";
import { proposeGrid } from "./building.ts";
import { withElevation } from "./elevation.ts";
import { shiftsOf } from "./operation.ts";
import type { LiteInput, Saved } from "./types.ts";

export const newLite = (): LiteInput => ({ kind: "new", industry: "general", postalCode: "", operation: {}, confirmed: {} });

function liteStudy(): Study {
  const s = newStudy(),
    size = { length: 350, width: 220, height: 28 },
    building = { ...s.building, ...size, ...proposeGrid(size).values };
  return {
    ...s,
    building,
    zones: [],
    shifts: shiftsOf({}),
    truck: "single",
    products: [withElevation({ ...product(), name: "Product A", height: 60, demand: 1000 }, building.height)],
  };
}
// One truck until the volumes say more: the count is not made up from example volumes.
export const fresh = (): Saved => ({ v: 2, name: "My warehouse", study: liteStudy(), budget: { ...newBudget(), fleet: 1 }, lite: newLite() });

/** A study saved or shared by this version or the one before; undefined when it is neither. */
export function readSaved(raw: any): Saved | undefined {
  if (raw?.study?.version !== 1 || !Array.isArray(raw.study.products) || !raw.study.products.length || !raw.study.building) return undefined;
  const base = { name: String(raw.name ?? "My warehouse"), study: raw.study as Study, budget: { ...newBudget(), ...raw.budget } };
  if (raw.v === 2) return { v: 2, ...base, lite: { ...newLite(), ...raw.lite, operation: { ...raw.lite?.operation }, confirmed: { ...raw.lite?.confirmed } } };
  // The version before had no zones and asked for the hourly volumes: they are kept as pallets a day.
  if (raw.v !== 1) return undefined;
  const day = (key: "inbound" | "outbound") => Math.round((raw.study.shifts ?? []).reduce((n: number, s: any) => n + s[key] * s.hours, 0)) || undefined;
  return { v: 2, ...base, lite: { ...newLite(), kind: "existing", operation: { inbound: day("inbound"), outbound: day("outbound") }, confirmed: { building: true, grid: true, products: true } } };
}

/** What a link carries, to tell whether two studies are the same one. The rows are drawn again from the rest. */
export const signature = (s: Saved) => JSON.stringify([s.name, { ...s.study, rows: undefined, rowsKey: undefined }, s.budget, s.lite]);
