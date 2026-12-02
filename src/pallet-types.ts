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
  /** Empty weight of the pallet, kg, when the type fixes it (a load without a pallet weighs nothing more). */
  weight?: number;
};

export const PALLET_TYPES: PalletType[] = [
  { id: "chep", name: "CHEP pallet", note: "Wood · about 90% of the market", label: "40 × 48 inch", l: 1219.2, w: 1016, height: 141, heights: [4, 5, 5.55, 6] },
  { id: "chep-plastic", name: "CHEP plastic pallet", note: "Plastic · CHEP brand", label: "40 × 48 inch", l: 1219.2, w: 1016, height: 141, heights: [4, 5, 5.55, 6] },
  { id: "block", name: "Block Pallet", note: "Wood", label: "40 × 48 inch", l: 1219.2, w: 1016, height: 6 * MM_PER_INCH },
  { id: "block-54", name: "Block Pallet", note: "Wood", label: "40 × 54 inch", l: 1371.6, w: 1016, height: 6 * MM_PER_INCH },
  { id: "industrial", name: "Industrial", note: "Wood", label: "39.37 × 47.24 inch", l: 1200, w: 1000, height: 6 * MM_PER_INCH },
  { id: "european", name: "Europallet", note: "Wood", label: "31.5 × 47.24 inch", l: 1200, w: 800, height: 6 * MM_PER_INCH },
  // A load that needs no pallet: the units stand on the floor or on the beams. The size is the area the units are laid on;
  // the pallet is as thin and as light as the calculation allows (it must be above zero), and nothing is drawn.
  { id: "none", name: "No pallet", note: "The load stands without a pallet", label: "area to fill", l: 1219.2, w: 1016, height: 1, weight: 0.001 },
];

/** True when the SKU has no pallet. */
export const hasNoPallet = (palletType?: string): boolean => palletType === "none";

/** The type a saved calculation uses: the one it names, or the first whose size it has (older saves did not name one). */
export function palletTypeOf(settings: { palletType?: string; p: { palletLength: number; palletWidth: number } }): PalletType | undefined {
  const named = PALLET_TYPES.find((t) => t.id === settings.palletType);
  if (named) return named;
  if (settings.palletType === "custom") return undefined;
  return PALLET_TYPES.find((t) => t.l === settings.p.palletLength && t.w === settings.p.palletWidth);
}
