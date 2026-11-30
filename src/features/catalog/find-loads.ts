import type { Answers } from "./fit/engine.ts";
import { INCHES_PER_METER } from "./units.ts";

const KG_PER_LB = 0.45359237;

/** One product of a project's SKU Wizard as the questions see it: how it is packed, and its loaded pallet. */
export type SkuLoad = { id: string; name: string; sku: string; packaging: string; weight: number; height: number };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** The answers the chosen SKUs give: they are pallets, in cases and/or totes as they are packed; the storage has to take
 *  the heaviest and the tallest of them, and there are as many pallet SKUs as chosen. The cases and totes are set both
 *  ways (a SKU taken off the list takes its totes off the answers). Nothing chosen gives nothing. */
export function answersFromLoads(loads: SkuLoad[]): { patch: Answers; lines: string[] } {
  if (!loads.length) return { patch: {}, lines: [] };
  const weight = Math.max(...loads.map((l) => l.weight));
  const height = Math.max(...loads.map((l) => l.height)) / 1000;
  const patch: Answers = {
    hPallet: true,
    hCase: loads.some((l) => l.packaging === "box"),
    hTote: loads.some((l) => l.packaging === "tote"),
    pSkus: clamp(loads.length, 1, 20000),
    pWeight: clamp(Math.round(weight / 50) * 50, 200, 2000),
    pHeight: clamp(Math.round(height * 100) / 100, 0.8, 2.5),
  };
  const kinds = [...new Set(loads.map((l) => (l.packaging === "tote" ? "totes" : l.packaging === "bag" ? "bags" : "cartons")))];
  return {
    patch,
    lines: [
      `${loads.length} ${loads.length === 1 ? "product" : "products"} of the SKU Wizard (${kinds.join(", ")} on pallets): heaviest pallet ${Math.round(weight / KG_PER_LB).toLocaleString("en-CA")} lb, tallest ${Math.round(height * INCHES_PER_METER)} in`,
    ],
  };
}
