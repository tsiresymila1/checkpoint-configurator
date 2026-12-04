import { skuCatalog, skuSummary } from "@/features/projects/sku-products";
import type { Answers } from "./fit/engine";
import { answersFromLoads, type SkuLoad } from "./find-loads";
import { answersFromStudy } from "./find-study";

/** The SKU Wizard products of a project, as loaded pallets (the ones that have a pallet pattern). */
export function projectLoads(tools: Record<string, any> | undefined, projectName?: string): SkuLoad[] {
  return skuCatalog(tools?.pallet, projectName).products.flatMap((item) => {
    const summary = skuSummary(item);
    return summary ? [{ id: item.id, name: item.name, sku: item.sku, packaging: summary.packaging, weight: summary.weight, height: summary.height }] : [];
  });
}

/** What the project already says that the guided questions ask: the pallets of the SKU Wizard products chosen (all of
 *  them when `chosen` is not given), and the clear height, shifts and pallets per hour of its warehouse study. Only what
 *  is known is proposed. */
export function answersFromProject(tools: Record<string, any> | undefined, chosen?: string[]): { patch: Answers; lines: string[] } {
  const loads = answersFromLoads(projectLoads(tools).filter((l) => !chosen || chosen.includes(l.id)));
  const study = answersFromStudy(tools?.warehouse);
  return { patch: { ...loads.patch, ...study.patch }, lines: [...loads.lines, ...study.lines] };
}
