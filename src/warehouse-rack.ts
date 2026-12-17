/** The selective bay of the WH Wizard: the one of a linked System Configurator configuration, else the standard one the
 *  configurator would choose for the pallet. Inches unless said otherwise. */
import { STD_D, STD_L } from "./features/system-configurator/domain/catalog.ts";

export type Rack = {
  configId: string;
  name: string;
  /** Pallets side by side on a beam. */
  pallets: number;
  beam: number;
  post: number;
  depth: number;
  flue: number;
  /** Top of each beam level, from the floor up. */
  heights: number[];
  floor: boolean;
};
type Load = { width: number; length: number; palletWidth: number; palletLength: number; rack?: Rack };

const CLEARANCE = 4, // between a pallet and a post, and between pallets
  POST = 3.25,
  /** Kept clear between the loads of two rows placed back to back. */
  BACK_GAP = 6;

/** A pallet shows its width to the aisle (short side, as in the configurator); its length goes into the depth. */
export const loadAlong = (p: Load) => Math.max(p.width, p.palletWidth);
export const loadDeep = (p: Load) => Math.max(p.length, p.palletLength);

export function beamFor(p: Load, pallets: number) {
  const needed = pallets * loadAlong(p) + (pallets + 1) * CLEARANCE;
  return STD_L.find((v: number) => v >= needed - 1e-6) ?? Math.ceil(needed / 12) * 12;
}

export function selectiveBay(p: Load) {
  const depth: number = p.rack?.depth ?? STD_D.find((v: number) => v >= loadDeep(p) - 6 - 1e-6) ?? Math.ceil(loadDeep(p) - 6),
    post = p.rack?.post ?? POST,
    /** What the load sticks out of the frame, on each side. */
    overhang = Math.max(0, (loadDeep(p) - depth) / 2);
  return {
    depth,
    post,
    overhang,
    /** Between the frames of two rows placed back to back. */
    flue: Math.max(p.rack?.flue ?? 0, 2 * overhang + BACK_GAP),
    /** Centre to centre of the frames of a bay. */
    pitch: (pallets: number) => (p.rack ? p.rack.beam : beamFor(p, pallets)) + post,
  };
}
