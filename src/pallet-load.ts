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
/** The CHEP wooden block pallet (North America, 48 × 40 in), from CHEP's published data sheet: 1219 × 1016 × 141 mm, nine
 *  blocks, a full perimeter base, deck boards on top, and 4-way fork entry: the same openings (about 345 × 90 mm) on
 *  the four faces. The proportions of the boards are those of the sheet (19 mm deck and base boards, 13 mm
 *  stringers); the colour is the natural wood. */
export function chepWoodPalletParts(p: PalletInput, _unit = 0.0254): LoadPart[] {
  const l = p.palletLength / 1000,
    w = p.palletWidth / 1000,
    h = p.palletHeight / 1000;
  const parts: LoadPart[] = [];
  const add = (x: number, y: number, z: number, a: number, b: number, c: number) =>
    parts.push({ position: [x, y, z], size: [a, b, c], tone: "wood" });
  const k = h / 141; // everything scales with the height asked
  const deck = 19 * k * 1.0,
    base = 19 * k,
    stringer = 13 * k,
    block = h - deck - base - stringer + stringer; // blocks run from the base board to the deck
  // The fork openings are the same size on the four faces: the same width (about 345 mm on a 40 x 48 in pallet) and the
  // same height, so the blocks are sized from the opening.
  const open = w * 0.34;
  const bl = (l - 2 * open) / 3,
    bw = (w - 2 * open) / 3;
  const xs = [-1, 0, 1].map((v) => v * (l / 2 - bl / 2));
  const zs = [-1, 0, 1].map((v) => v * (w / 2 - bw / 2));
  // Top deck: seven boards along the length.
  const board = w / 7;
  for (let i = 0; i < 7; i++) add(0, h - deck / 2, -w / 2 + board * (i + 0.5), l, deck, board * 0.86);
  // Nine blocks, and the base boards under them (one along each row of blocks: the full perimeter base).
  for (const z of zs) {
    add(0, base / 2, z, l, base, bw);
    for (const x of xs) add(x, base + (h - deck - base) / 2, z, bl, h - deck - base, bw);
  }
  // Stringers under the deck along the long sides (they leave the 90 mm opening).
  for (const z of [zs[0], zs[2]]) add(0, h - deck - stringer / 2, z, l, stringer, bw);
  // The same on the short sides, so that the four faces are alike: a base board under each row of blocks across the
  // pallet (the floor of every opening) and a stringer under the deck at both ends.
  for (const x of xs) add(x, base / 2, 0, bl, base, w);
  for (const x of [xs[0], xs[2]]) add(x, h - deck - stringer / 2, 0, bl, stringer, w);
  return parts;
}
/** The CHEP plastic pallet: nine feet in three rows with fork windows between them, a slotted deck (solid rim, a solid band down the middle, and
 *  cross slots on each side). All one light blue plastic. */
export function chepPlasticPalletParts(p: PalletInput): LoadPart[] {
  const l = p.palletLength / 1000,
    w = p.palletWidth / 1000,
    h = p.palletHeight / 1000;
  const parts: LoadPart[] = [];
  const add = (x: number, y: number, z: number, a: number, b: number, c: number) =>
    parts.push({ position: [x, y, z], size: [a, b, c], tone: "blue" });
  const skid = h * 0.66,
    floor = h * 0.1, // the thin rail that links the feet along the floor: it is the floor of each fork window
    deck = h - skid,
    rw = w * 0.17;
  // Nine feet (three rows of three) with open windows between them for the forks.
  const foot = l * 0.22;
  for (const v of [-1, 0, 1])
    for (const u of [-1, 0, 1]) add(u * (l / 2 - foot / 2), skid / 2, v * (w / 2 - rw / 2), foot, skid, rw);
  for (const v of [-1, 0, 1]) add(0, floor / 2, v * (w / 2 - rw / 2), l, floor, rw);
  const top = h - deck / 2;
  const rim = w * 0.07, // solid edge and middle band
    end = l * 0.05;
  for (const z of [-1, 0, 1]) add(0, top, z * (w / 2 - rim / 2), l, deck, rim);
  for (const x of [-1, 1]) add(x * (l / 2 - end / 2), top, 0, end, deck, w);
  // Cross slots: bars across each half of the deck between the rim and the middle band.
  const n = 18,
    span = l - 2 * end,
    pitch = span / n,
    bar = pitch * 0.55,
    half = w / 2 - rim * 1.5; // free width of one side
  for (const side of [-1, 1])
    for (let i = 0; i < n; i++)
      add(-span / 2 + pitch * (i + 0.5), top, side * (rim / 2 + half / 2), bar, deck, half);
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
