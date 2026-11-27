import { skuCatalog, skuSummary } from "@/features/projects/sku-products";
import type { Answers } from "./fit/engine";

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const FEET = 0.3048;

/** What the project already says that the guided questions ask: the unit loads, weight and height of the pallets of
 *  its SKU Wizard, and the clear height of its warehouse study. Only what is known is proposed. */
export function answersFromProject(tools: Record<string, any> | undefined): { patch: Answers; lines: string[] } {
  const patch: Answers = {};
  const lines: string[] = [];
  const loads = skuCatalog(tools?.pallet).products.flatMap((item) => {
    const summary = skuSummary(item);
    return summary ? [summary] : [];
  });
  if (loads.length) {
    patch.hPallet = true;
    if (loads.some((l) => l.packaging === "box")) patch.hCase = true;
    if (loads.some((l) => l.packaging === "tote")) patch.hTote = true;
    // The heaviest and the tallest pallet of the project: the storage has to take them.
    const weight = Math.max(...loads.map((l) => l.weight));
    const height = Math.max(...loads.map((l) => l.height)) / 1000;
    patch.pWeight = clamp(Math.round(weight / 50) * 50, 200, 2000);
    patch.pHeight = clamp(Math.round(height * 10) / 10, 0.8, 2.5);
    const kinds = [...new Set(loads.map((l) => (l.packaging === "tote" ? "totes" : l.packaging === "bag" ? "bags" : "cartons")))];
    lines.push(
      `${loads.length} ${loads.length === 1 ? "product" : "products"} in the SKU Wizard (${kinds.join(", ")} on pallets): heaviest pallet ${Math.round(weight).toLocaleString("en-CA")} kg, tallest ${height.toFixed(2)} m`,
    );
  }
  const building = tools?.warehouse?.version === 1 ? tools.warehouse.building : undefined;
  if (building && Number(building.height) > 0) {
    patch.H = clamp(Math.round((Number(building.height) * FEET) / 0.5) * 0.5, 4, 45);
    lines.push(`Clear height ${Number(building.height)} ft from the warehouse study (${patch.H} m)`);
  }
  return { patch, lines };
}
