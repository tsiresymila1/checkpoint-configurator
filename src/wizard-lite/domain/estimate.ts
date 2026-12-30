import { layout, type Study } from "../../warehouse-study.ts";
import { handling } from "./operation.ts";
import type { Saved } from "./types.ts";

/** What the server counts a budget from: quantities only, the prices stay there. */
export type Quantities = { system: Study["system"]; positions: number; truck: string; trucks: number; sqft: number; doors: number; new_building: boolean };
export function quantities({ study, lite }: Saved): Quantities {
  return {
    system: study.system,
    positions: layout(study).capacity,
    truck: study.truck,
    // One truck until the volumes say more.
    trucks: handling(study, lite.operation)?.trucks ?? 1,
    sqft: Math.round(study.building.length * study.building.width),
    doors: lite.operation.dockDoors ?? 0,
    new_building: lite.kind === "new",
  };
}
export const SECTIONS = { racking: "Racking, delivered and installed", trucks: "Lift trucks", building: "Building", slab: "Floor slab", doors: "Dock doors" } as const;
export const cad = (n: number) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
/** The day the prices were set, said wherever a range is shown. */
export const priceDate = (e: { priced_at: number | null }) => (e.priced_at ? `Prices of ${new Date(e.priced_at * 1000).toLocaleDateString("en-CA", { day: "numeric", month: "long", year: "numeric" })}` : "");
export const ownCosts = (s: Saved) => s.costs.reduce((sum, c) => sum + c.amount, 0);
