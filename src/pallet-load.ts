import { layerBoxes, type PalletInput, type Pattern } from "./pallet-engine.ts";
export type LoadOrigin = {
  position: [number, number, number];
  rotation: number;
  tilt?: number;
};
export type LoadPart = {
  position: [number, number, number];
  size: [number, number, number];
};
export const oneLoad: LoadOrigin[] = [{ position: [0, 0, 0], rotation: 0 }];
export function palletBoards(p: PalletInput): LoadPart[] {
  const l = p.palletLength / 1000,
    w = p.palletWidth / 1000,
    h = p.palletHeight / 1000,
    t = h * 0.13;
  const parts: LoadPart[] = [];
  const add = (
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
  ) => parts.push({ position: [x, y, z], size: [a, b, c] });
  for (let i = 0; i < 7; i++)
    add(0, h - t / 2, -w / 2 + (w / 7) * (i + 0.5), l, t, (w / 7) * 0.82);
  for (const v of [-1, 0, 1]) {
    add(0, t / 2, v * (w / 2 - w * 0.08), l, t, w * 0.16);
    add(v * l * 0.4, h - t * 1.5, 0, l * 0.15, t, w);
  }
  for (const x of [-1, 0, 1])
    for (const z of [-1, 0, 1])
      add(x * l * 0.4, h * 0.435, z * w * 0.4, l * 0.15, h * 0.61, w * 0.16);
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
