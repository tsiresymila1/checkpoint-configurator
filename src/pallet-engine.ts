export type PalletInput = {
  length: number;
  width: number;
  height: number;
  weight: number;
  palletLength: number;
  palletWidth: number;
  palletHeight: number;
  palletWeight: number;
  maxHeight: number;
  maxWeight: number;
  layers: number;
};
export type Placement = { x: number; y: number; length: number; width: number };
export type Pattern = { name: string; boxes: Placement[] };
export type PackingOptions = { quantity?: number; overhang?: number };
export const example: PalletInput = {
  length: 400,
  width: 300,
  height: 250,
  weight: 10,
  palletLength: 1200,
  palletWidth: 1000,
  palletHeight: 152,
  palletWeight: 25,
  maxHeight: 1800,
  maxWeight: 1000,
  layers: 5,
};
export function validatePallet(p: PalletInput) {
  if (Object.values(p).some((v) => !Number.isFinite(v) || v <= 0))
    return "Enter a positive number in every field.";
  if (!Number.isInteger(p.layers) || p.layers > 100)
    return "Use between 1 and 100 whole layers.";
  if (
    Math.min(p.length, p.width, p.height) < 20 ||
    Math.max(p.palletLength, p.palletWidth) > 3000
  )
    return "Carton dimensions must be at least 0.79 inch; pallet dimensions cannot exceed 118.11 inch.";
  return "";
}
// Compare uniform and split-strip patterns; this is not an exhaustive packing solver.
export function palletPatterns(
  p: PalletInput,
  options: PackingOptions = {},
): Pattern[] {
  if (validatePallet(p)) return [];
  const overhang = options.overhang ?? 0;
  if (!Number.isFinite(overhang) || overhang < 0 || overhang > 150) return [];
  if (
    options.quantity !== undefined &&
    (!Number.isInteger(options.quantity) ||
      options.quantity < 1 ||
      options.quantity > 500)
  )
    return [];
  const candidates: Pattern[] = [];
  for (const swap of [false, true]) {
    const L = (swap ? p.palletWidth : p.palletLength) + 2 * overhang,
      W = (swap ? p.palletLength : p.palletWidth) + 2 * overhang;
    for (const rotate of [false, true]) {
      const a = rotate ? p.width : p.length,
        b = rotate ? p.length : p.width;
      for (let rows = 0; rows <= Math.floor(W / b); rows++) {
        const count =
          rows * Math.floor(L / a) +
          Math.floor((W - rows * b) / a) * Math.floor(L / b);
        if (count === 0 || count > 500) continue;
        const boxes: Placement[] = [];
        const add = (x: number, y: number, l: number, w: number) =>
          boxes.push(
            swap
              ? { x: y, y: x, length: w, width: l }
              : { x, y, length: l, width: w },
          );
        for (let j = 0; j < rows; j++)
          for (let i = 0; i < Math.floor(L / a); i++) add(i * a, j * b, a, b);
        for (let j = 0; j < Math.floor((W - rows * b) / a); j++)
          for (let i = 0; i < Math.floor(L / b); i++)
            add(i * b, rows * b + j * a, b, a);
        if (options.quantity && boxes.length < options.quantity) continue;
        const chosen = options.quantity
          ? boxes.slice(0, options.quantity)
          : boxes;
        const length = Math.max(...chosen.map((b) => b.x + b.length)),
          width = Math.max(...chosen.map((b) => b.y + b.width));
        const centered = chosen.map((b) => ({
          ...b,
          x: b.x + (p.palletLength - length) / 2,
          y: b.y + (p.palletWidth - width) / 2,
        }));
        if (centered.length && centered.length <= 500)
          candidates.push({
            name:
              rows === 0
                ? "Rotated rows"
                : rows === Math.floor(W / b)
                  ? "Straight rows"
                  : "Mixed rows",
            boxes: centered,
          });
      }
    }
  }
  // Between patterns with as many boxes, the one that stays on the pallet comes first (a block that fits the
  // pallet must not be offered turned by 90 degrees and overhanging).
  const outside = (q: Pattern) =>
    q.boxes.reduce((sum, b) => {
      const w = Math.max(0, Math.min(b.x + b.length, p.palletLength) - Math.max(b.x, 0)),
        h = Math.max(0, Math.min(b.y + b.width, p.palletWidth) - Math.max(b.y, 0));
      return sum + b.length * b.width - w * h;
    }, 0);
  const seen = new Set<string>();
  return candidates
    .sort((a, b) => b.boxes.length - a.boxes.length || outside(a) - outside(b))
    .filter((p) => {
      const key = p.boxes
        .map((b) => `${b.x},${b.y},${b.length},${b.width}`)
        .sort()
        .join(";");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8);
}
export function palletTotals(p: PalletInput, pattern: Pattern | undefined) {
  const perLayer = pattern?.boxes.length ?? 0,
    units = perLayer * p.layers,
    height = p.palletHeight + p.layers * p.height,
    weight = p.palletWeight + units * p.weight;
  const boxes = pattern?.boxes ?? [],
    loadLength = boxes.length
      ? Math.max(...boxes.map((b) => b.x + b.length)) -
        Math.min(...boxes.map((b) => b.x))
      : 0,
    loadWidth = boxes.length
      ? Math.max(...boxes.map((b) => b.y + b.width)) -
        Math.min(...boxes.map((b) => b.y))
      : 0;
  return {
    perLayer,
    units,
    height,
    weight,
    loadLength,
    loadWidth,
    overhangLength: Math.max(0, (loadLength - p.palletLength) / 2),
    overhangWidth: Math.max(0, (loadWidth - p.palletWidth) / 2),
    coverage:
      ((perLayer * p.length * p.width) / (p.palletLength * p.palletWidth)) *
      100,
    heightOK: height <= p.maxHeight,
    weightOK: weight <= p.maxWeight,
  };
}
export function layerBoxes(
  pattern: Pattern,
  p: PalletInput,
  layer: number,
  alignment: string,
) {
  return pattern.boxes.map((b) => ({
    ...b,
    x:
      layer % 2 && ["mirror-x", "rotate"].includes(alignment)
        ? p.palletLength - b.x - b.length
        : b.x,
    y:
      layer % 2 && ["mirror-y", "rotate"].includes(alignment)
        ? p.palletWidth - b.y - b.width
        : b.y,
  }));
}
