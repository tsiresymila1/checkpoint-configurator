import {
  palletPatterns,
  palletTotals,
  validatePallet,
  type PalletInput,
} from "../../pallet-engine.ts";
import type { Product } from "../../warehouse-study.ts";

export function palletProductDefaults(
  settings: any,
): Partial<Product> | undefined {
  const p = settings?.p as PalletInput | undefined;
  if (!p || validatePallet(p)) return;
  const patterns = palletPatterns(p, {
    quantity:
      settings.quantityMode === "manual" ? settings.quantity : undefined,
    overhang: settings.overhang ? settings.allowance : 0,
  });
  const pattern =
    patterns[settings.fullLoad ? 0 : Math.min(settings.selected ?? 0, patterns.length - 1)];
  if (!pattern) return;
  const totals = palletTotals(p, pattern);
  const inches = (mm: number) => Math.round((mm / 25.4) * 100) / 100;
  const values = {
    width: inches(Math.max(p.palletWidth, totals.loadWidth)),
    length: inches(Math.max(p.palletLength, totals.loadLength)),
    height: inches(totals.height),
    pallet: "Custom",
    palletWidth: inches(p.palletWidth),
    palletLength: inches(p.palletLength),
  };
  if (
    [
      values.width,
      values.length,
      values.height,
      values.palletWidth,
      values.palletLength,
    ].some((v) => v < 1 || v > 240)
  )
    return;
  return values;
}
