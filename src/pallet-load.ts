import { layerBoxes, type PalletInput, type Pattern } from "./pallet-engine.ts";
export type LoadOrigin = {
  position: [number, number, number];
  rotation: number;
  tilt?: number;
};
export type LoadPart = {
  position: [number, number, number];
  size: [number, number, number];
  /** Natural wood, the blue of a CHEP pallet, or a darker blue for recessed details. */
  tone?: "wood" | "blue" | "dark";
};
export const oneLoad: LoadOrigin[] = [{ position: [0, 0, 0], rotation: 0 }];
/** How the pallet looks: a CHEP pallet has blue stringers and blocks and natural deck boards; the CHEP plastic pallet is
 *  blue all over; the others are natural wood. */
export type PalletStyle = "chep" | "plastic" | "wood";
export const palletStyleOf = (palletType?: string): PalletStyle =>
  palletType === "chep" ? "chep" : palletType === "chep-plastic" ? "plastic" : "wood";

/** A nine-block pallet: seven boards on top, three stringers along the length, nine blocks, three boards underneath. */
export function palletBoards(p: PalletInput, style: PalletStyle = "wood"): LoadPart[] {
  const l = p.palletLength / 1000,
    w = p.palletWidth / 1000,
    h = p.palletHeight / 1000,
    deck = h * 0.15,
    stringer = h * 0.2,
    bottom = h * 0.15,
    sw = w * 0.14,
    bl = l * 0.15,
    blockH = h - deck - stringer - bottom;
  const structure = style === "wood" ? "wood" : "blue";
  const boards = style === "plastic" ? "blue" : "wood";
  const parts: LoadPart[] = [];
  const add = (x: number, y: number, z: number, a: number, b: number, c: number, tone: "wood" | "blue") =>
    parts.push({ position: [x, y, z], size: [a, b, c], tone });
  // The deck: seven boards across the width, along the length of the pallet.
  for (let i = 0; i < 7; i++) add(0, h - deck / 2, -w / 2 + (w / 7) * (i + 0.5), l, deck, (w / 7) * 0.82, boards);
  // Three stringers along the length, under the deck, and nine blocks under them.
  for (const v of [-1, 0, 1]) {
    const z = v * (w / 2 - sw / 2);
    add(0, h - deck - stringer / 2, z, l, stringer, sw, structure);
    for (const x of [-1, 0, 1]) add(x * (l / 2 - bl / 2), bottom + blockH / 2, z, bl, blockH, sw, structure);
  }
  // Three boards underneath, across the width, at the line of the blocks.
  for (const x of [-1, 0, 1]) add(x * (l / 2 - bl / 2), bottom / 2, 0, bl, bottom, w, boards);
  return parts;
}
/** `unit` is the length of one inch in the units of the result (metres by default; 1 when the result is in inches). */
export function chepWoodPalletParts(p: PalletInput, unit = 0.0254): LoadPart[] {
  const l = p.palletLength / 1000,
    w = p.palletWidth / 1000,
    h = p.palletHeight / 1000;
  const IN = unit;
  const parts: LoadPart[] = [];
  const add = (x: number, y: number, z: number, a: number, b: number, c: number, tone: "wood" | "blue" | "dark") =>
    parts.push({ position: [x, y, z], size: [a, b, c], tone });
  // Solid blue CHEP base: visible as a full band between the beam and the load.
  // The base reaches up to the deck boards: no gap under the load.
  const base = h - IN * 0.8;
  add(0, base / 2, 0, l, base, w, "blue");
  // Two recessed windows on each long side.
  for (const sz of [-1, 1])
    for (const px of [-l * 0.26, l * 0.26])
      add(px, h * 0.4, sz * (w / 2 + IN * 0.02), l * 0.3, base * 0.55, IN * 0.06, "dark");
  // Light wooden deck boards on top, with a thin blue rim flush to the deck.
  const boards = 11;
  for (let i = 0; i < boards; i++)
    add(0, h - IN * 0.4, -w / 2 + (w / boards) * (i + 0.5), l - IN * 1.6, IN * 0.8, (w / boards) * 0.88, "wood");
  for (const sz of [-1, 1]) add(0, h - IN * 0.4, sz * (w / 2 - IN * 0.4), l, IN * 0.8, IN * 0.8, "blue");
  for (const sx of [-1, 1]) add(sx * (l / 2 - IN * 0.4), h - IN * 0.4, 0, IN * 0.8, IN * 0.8, w - IN * 1.6, "blue");
  return parts;
}
export function packageParts(
  p: PalletInput,
  pattern: Pattern | undefined,
  layers: number,
  alignment: string,
  single = false,
): LoadPart[] {
  const items = single
    ? [{ x: 0, y: 0, length: p.length, width: p.width, layer: 0 }]
    : Array.from({ length: layers }, (_, layer) =>
        pattern
          ? layerBoxes(pattern, p, layer, alignment).map((b) => ({
              ...b,
              layer,
            }))
          : [],
      ).flat();
  return items.map((b) => ({
    position: [
      single ? 0 : (b.x + b.length / 2 - p.palletLength / 2) / 1000,
      (single ? 0 : p.palletHeight / 1000) +
        ((b.layer + 0.5) * p.height) / 1000,
      single ? 0 : (b.y + b.width / 2 - p.palletWidth / 2) / 1000,
    ],
    size: [(b.length - 1) / 1000, (p.height - 1) / 1000, (b.width - 1) / 1000],
  }));
}
// Detailed units are useful once the pallet occupies at least 28 vertical pixels.
export function detailedLoadIndices(
  origins: LoadOrigin[],
  camera: [number, number, number],
  height: number,
  pixelHeight: number,
  fov: number,
  budget: number,
  units: number,
) {
  const scale = pixelHeight / (2 * Math.tan((fov * Math.PI) / 360));
  return origins
    .map((origin, index) => ({
      index,
      distance: Math.hypot(...origin.position.map((v, i) => v - camera[i])),
    }))
    .filter((v) => (height * scale) / Math.max(v.distance, 0.01) >= 28)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, Math.max(1, Math.floor(budget / Math.max(1, units))))
    .map((v) => v.index)
    .sort((a, b) => a - b);
}
