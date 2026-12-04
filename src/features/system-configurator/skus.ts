import { skuSummary, type SkuProduct } from "../projects/sku-products.ts";
import { palletPatterns } from "../../pallet-engine.ts";
import { packageParts } from "../../pallet-load.ts";

const MM_PER_INCH = 25.4;
const KG_PER_LB = 0.45359237;
const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;

/** The loaded pallets of the project's SKU Wizard products, as the configurator wants them (inches and pounds):
 *  the size of the load on its pallet and the loaded weight. Products without a valid pallet are left out. */
export function configuratorSkus(items: SkuProduct[]): { id: string; ref: string; name: string; l: number; w: number; h: number; wt: number; palletType?: string; packaging?: string; palletL?: number; palletW?: number; palletH?: number; units?: { position: [number, number, number]; size: [number, number, number] }[] }[] {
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
        ref: item.id,
        name: item.name,
        l: round(Math.max(s.unit.palletLength, s.loadLength) / MM_PER_INCH),
        w: round(Math.max(s.unit.palletWidth, s.loadWidth) / MM_PER_INCH),
        h: round(s.height / MM_PER_INCH),
        wt: Math.round(s.weight / KG_PER_LB),
        palletType: (item.settings as any)?.palletType,
        packaging: (item.settings as any)?.packaging,
        palletL: round(s.unit.palletLength / MM_PER_INCH),
        palletW: round(s.unit.palletWidth / MM_PER_INCH),
        // A load without a pallet has no pallet height: it stands on the beams.
        palletH: (item.settings as any)?.palletType === "none" ? 0 : round(s.unit.palletHeight / MM_PER_INCH),
        // The units of the load exactly as the SKU Wizard lays them (boxes, totes or bags), in inches: x along the pallet length,
        // y up from the pallet base, z across its width, centred on the pallet.
        units: unitsOf(item),
      },
    ];
  });
}

/** Every unit of the SKU's load, as the SKU Wizard draws them (same pattern, layers and alignment), in inches. */
function unitsOf(item: SkuProduct) {
  const st: any = item.settings;
  if (!st?.p) return undefined;
  const patterns = palletPatterns(st.p, { quantity: st.quantityMode === "manual" ? st.quantity : undefined, overhang: st.overhang ? st.allowance : 0 });
  const pattern = patterns[st.fullLoad ? 0 : Math.min(st.selected ?? 0, patterns.length - 1)];
  if (!pattern) return undefined;
  const parts = packageParts(st.p, pattern, st.p.layers, st.alignment ?? "parallel", !!st.fullLoad && false);
  if (parts.length > 600) return undefined;
  const k = 1000 / MM_PER_INCH;
  return parts.map((q) => ({
    position: q.position.map((v) => round(v * k, 2)) as [number, number, number],
    size: q.size.map((v) => round(v * k, 2)) as [number, number, number],
  }));
}
