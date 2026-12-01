import { skuSummary, type SkuProduct } from "../projects/sku-products.ts";

const MM_PER_INCH = 25.4;
const KG_PER_LB = 0.45359237;
const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;

/** The loaded pallets of the project's SKU Wizard products, as the configurator wants them (inches and pounds):
 *  the size of the load on its pallet and the loaded weight. Products without a valid pallet are left out. */
export function configuratorSkus(items: SkuProduct[]): { id: string; name: string; l: number; w: number; h: number; wt: number; palletType?: string; packaging?: string; palletL?: number; palletW?: number; palletH?: number }[] {
  const seen = new Map<string, number>();
  return items.flatMap((item) => {
    const s = skuSummary(item);
    if (!s) return [];
    const base = item.sku || item.id;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return [
      {
        id: n > 1 ? `${base}-${n}` : base,
        name: item.name,
        l: round(Math.max(s.unit.palletLength, s.loadLength) / MM_PER_INCH),
        w: round(Math.max(s.unit.palletWidth, s.loadWidth) / MM_PER_INCH),
        h: round(s.height / MM_PER_INCH),
        wt: Math.round(s.weight / KG_PER_LB),
        palletType: (item.settings as any)?.palletType,
        packaging: (item.settings as any)?.packaging,
        palletL: round(s.unit.palletLength / MM_PER_INCH),
        palletW: round(s.unit.palletWidth / MM_PER_INCH),
        palletH: round(s.unit.palletHeight / MM_PER_INCH),
      },
    ];
  });
}
