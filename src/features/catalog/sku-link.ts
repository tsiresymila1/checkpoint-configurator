import { skuCatalog } from "@/features/projects/sku-products";
import { validatePallet } from "@/pallet-engine";
import type { Spec } from "./specs";

/** What the SKU Wizard of a project says about the goods the client stores, in the words of the shop's
 *  "Product type" filter. The wizard builds pallet loads out of cartons, bags or totes: so every valid SKU gives
 *  a pallet, and the packaging it is made of. */
export type UnitLoad = "pallet" | "box" | "bag" | "tote";

export const LOAD_LABEL: Record<UnitLoad, string> = {
  pallet: "Pallet",
  box: "Case / carton",
  bag: "Bag / sack",
  tote: "Tote / bin",
};
// The words an option of the matrix may use for each load (the managers name the options, so match on meaning).
const LOAD_WORDS: Record<UnitLoad, string[]> = {
  pallet: ["pallet", "palette", "skid"],
  box: ["case", "carton", "box"],
  bag: ["bag", "sack"],
  tote: ["tote", "bin"],
};
const ORDER: UnitLoad[] = ["pallet", "box", "tote", "bag"];

export type SkuLoads = { products: number; loads: UnitLoad[] };

/** The unit loads of the products of the SKU Wizard (the `pallet` tool settings of a project). */
export function unitLoadsOf(saved: unknown): SkuLoads {
  const found = new Set<UnitLoad>();
  let products = 0;
  for (const item of skuCatalog(saved).products) {
    const p = item.settings?.p;
    if (!p || validatePallet(p)) continue; // a SKU that is not filled in says nothing yet
    products += 1;
    found.add("pallet");
    const packaging = item.settings?.packaging;
    found.add(packaging === "bag" || packaging === "tote" ? packaging : "box");
  }
  return { products, loads: ORDER.filter((l) => found.has(l)) };
}

export type Suggestion = {
  /** The "Product type" spec of the matrix. */
  spec: Spec;
  /** Its options that fit the loads, as the matrix names them. */
  options: string[];
  /** The loads no option of the spec stands for. */
  unmatched: UnitLoad[];
};

/** The filter the loads of a project suggest: the first choice spec under "Product type" with options that fit. */
export function suggestFor(loads: UnitLoad[], specs: Spec[]): Suggestion | null {
  if (!loads.length) return null;
  for (const spec of specs.filter((s) => s.section === "product_type" && s.kind === "choice")) {
    const options = new Set<string>();
    const unmatched: UnitLoad[] = [];
    for (const load of loads) {
      const hit = spec.options.filter((o) => LOAD_WORDS[load].some((w) => o.toLowerCase().includes(w)));
      if (hit.length) hit.forEach((o) => options.add(o));
      else unmatched.push(load);
    }
    if (options.size) return { spec, options: spec.options.filter((o) => options.has(o)), unmatched };
  }
  return null;
}
