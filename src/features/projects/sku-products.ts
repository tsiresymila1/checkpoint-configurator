import type { palletDefaults } from "../../PalletCalculator";
import { palletProductDefaults } from "./pallet-product.ts";
import { palletPatterns, palletTotals } from "../../pallet-engine.ts";
import { product, type Product, type Study } from "../../warehouse-study.ts";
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
/** The naming rule of the products: "Project Name / SKU 1", "Project Name / SKU 2"… A long project name is cut so
 *  that the whole stays within the 80 characters a product name may have. */
export function skuName(projectName: string | undefined, count: number): string {
  const tail = `SKU ${count}`;
  const head = (projectName ?? "").trim().slice(0, 80 - tail.length - 3).trim();
  return head ? `${head} / ${tail}` : tail;
}
export function skuCatalog(saved: any, projectName?: string): SkuCatalog {
  if (saved?.version === 2 && Array.isArray(saved.products)) return saved;
  return {
    version: 2,
    activeProductId: "legacy",
    products: [
      {
        id: "legacy",
        name: skuName(projectName, 1),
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
  const loaded = skuSummary(item);
  return { ...dimensions, name: item.name, sourceSkuId: item.id, ...(loaded ? { weight: Math.round(loaded.weight / 0.45359237) } : {}) };
}
export function syncSkuProducts(
  products: Product[],
  catalog: SkuCatalog,
  dismissed: string[] = [],
): Product[] {
  const synced = products.map((p) => {
    const source = catalog.products.find((s) => s.id === p.sourceSkuId);
    const values = source && skuProductValues(source);
    return values ? { ...p, ...values } : p;
  });
  const missing = catalog.products.filter(
    (item) => !dismissed.includes(item.id) && !synced.some((p) => p.sourceSkuId === item.id),
  );
  for (const item of missing) {
    const values = skuProductValues(item);
    if (values && synced.length < 30) synced.push({ ...product(), ...values });
  }
  return synced;
}
export function skuSummary(item: SkuProduct) {
  const s = item.settings;
  if (!s) return;
  const patterns = palletPatterns(s.p, {
    quantity: s.quantityMode === "manual" ? s.quantity : undefined,
    overhang: s.overhang ? s.allowance : 0,
  });
  const pattern = patterns[s.fullLoad ? 0 : Math.min(s.selected ?? 0, patterns.length - 1)];
  if (!pattern) return;
  return {
    ...palletTotals(s.p, pattern),
    pattern: pattern.name,
    packaging: s.packaging ?? "box",
    layers: s.p.layers,
    unit: s.p,
  };
}

export function skuLoadPreviews(study: Study, items: SkuProduct[]) {
  const widths = study.products.map(
    (p) => Math.max(p.width, p.palletWidth) / 12,
  );
  const width =
    widths.reduce((a, b) => a + b, 0) + Math.max(0, widths.length - 1) * 8;
  let x = study.building.width / 2 - width / 2;
  const loads = study.products.flatMap((p, i) => {
    const position: [number, number, number] = [
      x + widths[i] / 2,
      0,
      study.building.length / 2,
    ];
    x += widths[i] + 8;
    const source = items.find((s) => s.id === p.sourceSkuId);
    const raw = source?.settings;
    const settings = raw
      ? {
          ...raw,
          packaging: raw.packaging ?? "box",
          alignment: raw.alignment ?? "parallel",
        }
      : undefined;
    if (!settings || !skuProductValues(source!)) return [];
    const patterns = palletPatterns(settings.p, {
      quantity:
        settings.quantityMode === "manual" ? settings.quantity : undefined,
      overhang: settings.overhang ? settings.allowance : 0,
    });
    const pattern =
      patterns[settings.fullLoad ? 0 : Math.min(settings.selected ?? 0, patterns.length - 1)];
    return pattern ? [{ id: p.id, position, settings, pattern }] : [];
  });
  const length = Math.max(
    1,
    ...study.products.map((p) => Math.max(p.length, p.palletLength) / 12),
  );
  const height = Math.max(
    1,
    ...study.products.map(
      (p) =>
        (p.height / 12 + 0.5) *
        (loads.some((l) => l.id === p.id) ? 1 : Math.min(4, Math.max(1, p.levels))),
    ),
  );
  return {
    loads,
    focus: loads.length
      ? {
          width,
          length,
          height,
          minX: study.building.width / 2 - width / 2,
          minZ: study.building.length / 2 - length / 2,
        }
      : undefined,
  };
}
