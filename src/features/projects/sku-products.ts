import type { palletDefaults } from "../../PalletCalculator";
import { palletProductDefaults } from "./pallet-product.ts";
import { palletPatterns, palletTotals } from "../../pallet-engine.ts";
import type { Product } from "../../warehouse-study.ts";
export type SkuSettings = typeof palletDefaults;
export type SkuProduct = {
  id: string;
  name: string;
  sku: string;
  settings?: SkuSettings;
};
export type SkuCatalog = {
  version: 2;
  activeProductId: string;
  products: SkuProduct[];
};
export function skuCatalog(saved: any): SkuCatalog {
  if (saved?.version === 2 && Array.isArray(saved.products)) return saved;
  return {
    version: 2,
    activeProductId: "legacy",
    products: [
      {
        id: "legacy",
        name: "Product 1",
        sku: "SKU-001",
        ...(saved?.p ? { settings: saved } : {}),
      },
    ],
  };
}
export function skuProductValues(
  item: SkuProduct,
): Partial<Product> | undefined {
  const dimensions = palletProductDefaults(item.settings);
  if (!dimensions) return;
  return { ...dimensions, name: item.name, sourceSkuId: item.id };
}
export function syncSkuProducts(
  products: Product[],
  catalog: SkuCatalog,
): Product[] {
  return products.map((p) => {
    const source = catalog.products.find((s) => s.id === p.sourceSkuId);
    const values = source && skuProductValues(source);
    return values ? { ...p, ...values } : p;
  });
}
export function skuSummary(item: SkuProduct) {
  const s = item.settings;
  if (!s) return;
  const patterns = palletPatterns(s.p, {
    quantity: s.quantityMode === "manual" ? s.quantity : undefined,
    overhang: s.overhang ? s.allowance : 0,
  });
  const pattern = patterns[Math.min(s.selected ?? 0, patterns.length - 1)];
  if (!pattern) return;
  return {
    ...palletTotals(s.p, pattern),
    pattern: pattern.name,
    packaging: s.packaging,
    layers: s.p.layers,
    unit: s.p,
  };
}
