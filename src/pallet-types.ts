const MM_PER_INCH = 25.4;

/** The pallets offered in the SKU Wizard. Sizes are in mm (the interface shows inches). The CHEP pallets are about 90% of
 *  the market: their height starts at 5 inches and can be 4 to 6. */
export type PalletType = {
  id: string;
  name: string;
  note: string;
  label: string;
  l: number;
  w: number;
  /** Default height of the pallet, mm. */
  height: number;
  /** The heights (inches) that can be chosen from a list, when the pallet only comes in a few. */
  heights?: number[];
};

export const PALLET_TYPES: PalletType[] = [
  { id: "chep", name: "CHEP pallet", note: "Wood · about 90% of the market", label: "48 × 40 inch", l: 1219.2, w: 1016, height: 5 * MM_PER_INCH, heights: [4, 5, 6] },
  { id: "chep-plastic", name: "CHEP plastic pallet", note: "Plastic · CHEP brand", label: "48 × 40 inch", l: 1219.2, w: 1016, height: 5 * MM_PER_INCH, heights: [4, 5, 6] },
  { id: "block", name: "Block Pallet", note: "Wood", label: "48 × 40 inch", l: 1219.2, w: 1016, height: 6 * MM_PER_INCH },
  { id: "block-54", name: "Block Pallet", note: "Wood", label: "54 × 40 inch", l: 1371.6, w: 1016, height: 6 * MM_PER_INCH },
  { id: "industrial", name: "Industrial", note: "Wood", label: "47.24 × 39.37 inch", l: 1200, w: 1000, height: 6 * MM_PER_INCH },
  { id: "european", name: "Europallet", note: "Wood", label: "47.24 × 31.5 inch", l: 1200, w: 800, height: 6 * MM_PER_INCH },
];

/** The type a saved calculation uses: the one it names, or the first whose size it has (older saves did not name one). */
export function palletTypeOf(settings: { palletType?: string; p: { palletLength: number; palletWidth: number } }): PalletType | undefined {
  const named = PALLET_TYPES.find((t) => t.id === settings.palletType);
  if (named) return named;
  if (settings.palletType === "custom") return undefined;
  return PALLET_TYPES.find((t) => t.l === settings.p.palletLength && t.w === settings.p.palletWidth);
}
