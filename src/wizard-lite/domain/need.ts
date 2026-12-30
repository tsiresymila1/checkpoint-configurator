import { parseNeed } from "../../features/system-configurator/agents/needs.ts";
import { product, type Product, type Study } from "../../warehouse-study.ts";
import { setShare, shareTarget } from "./operation.ts";

export type NeedResult = {
  products: Product[];
  target?: number;
  /** A clear height written in the text: the building already has one, the person chooses. */
  height?: number;
  understood: string[];
  ignored: string[];
};
const PALLETS = /(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)(?:\s*[x×]\s*(\d+(?:\.\d+)?))?/gi;
/** "60 in high" is about the pallet; the reader shared with the other tools knows it as "height 60 in". */
const HIGH = /(\d+(?:\.\d+)?)\s*(in|inches|inch|"|cm)\s*(?:high|tall)\b/gi;
/** Sizes in centimetres or millimetres, as they come from Europe. */
const METRIC = /(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)(?:\s*[x×]\s*(\d+(?:\.\d+)?))?\s*(cm|mm)\b/gi;
const PERCENT = /(\d+(?:\.\d+)?)\s*%/g;

/** The same text in the words the shared reader knows. */
const plain = (text: string) =>
  text
    .replace(/(\d)\s*by\s*(?=\d)/gi, "$1 x ")
    .replace(/(\d)\s*po\b/gi, "$1 in")
    .replace(METRIC, (_, a, b, c, unit) => [a, b, c].filter(Boolean).map((v) => Math.round(Number(v) / (unit.toLowerCase() === "mm" ? 25.4 : 2.54))).join(" x "))
    .replace(/\b(?:store|hold|stock)\s+(\d[\d,]*)\s+pallets\b/gi, "$1 positions")
    .replace(HIGH, "height $1 $2");

/** What a person writes about their pallets, over the products of the study. Several sizes make several products, up to
 *  thirty. Lengths are inches; the short side of the pallet faces the aisle. */
export function readNeed(written: string, study: Study): NeedResult {
  const text = plain(written);
  const sizes = [...text.matchAll(PALLETS)].slice(0, 30),
    // Each product is read in its own piece of the text: from its size to the next one.
    starts = sizes.map((m, i) => (i ? m.index : 0)),
    pieces = sizes.length > 1 ? starts.map((from, i) => text.slice(from, starts[i + 1])) : [text],
    reads = pieces.map((piece) => parseNeed(piece.replace(PERCENT, " "))),
    understood: string[] = [];
  let target: number | undefined, height: number | undefined, levels: number | undefined;
  for (const r of reads) {
    target ??= r.requirements.find((q) => q.key === "target")?.value ?? undefined;
    levels ??= r.requirements.find((q) => q.key === "levels")?.value ?? undefined;
    height ??= r.clearHeightIn;
  }
  let products = reads.length > 1 ? reads.map((_, i) => study.products[i] ?? { ...product(), name: `Product ${i + 1}`, demand: 0 }) : study.products;
  products = products.map((p, i) => {
    const pallet = (reads.length > 1 ? reads[i] : reads[0]).pallet,
      next = { ...p };
    if (pallet.l && pallet.w) {
      next.palletWidth = next.width = Math.min(pallet.l, pallet.w);
      next.palletLength = next.length = Math.max(pallet.l, pallet.w);
      if (i === 0 || reads.length > 1) understood.push(`${p.name}: ${next.palletWidth} in facing the aisle, ${next.palletLength} in deep`);
    }
    if (pallet.h) next.height = pallet.h;
    if (pallet.wt) next.weight = pallet.wt;
    if (levels) next.levels = levels;
    if (i === 0 || reads.length > 1) understood.push(...[pallet.h ? `${p.name}: ${pallet.h} in high` : "", pallet.wt ? `${p.name}: ${pallet.wt.toLocaleString("en-CA")} lb` : ""].filter(Boolean));
    return next;
  });
  if (levels) understood.push(`${levels} levels, the floor included`);
  const percents = [...text.matchAll(PERCENT)].map((m) => Number(m[1]));
  if (target) understood.push(`${target.toLocaleString("en-CA")} pallet positions`);
  if (reads.length > 1 || target) products = shareTarget(products.some((p) => p.demand) && reads.length === 1 ? products : products.map((p) => ({ ...p, demand: 1 })), target ?? study.products.reduce((n, p) => n + p.demand, 0));
  if (products.length > 1 && percents.length === products.length && Math.abs(percents.reduce((a, b) => a + b, 0) - 100) < 1) {
    const total = products.reduce((n, p) => n + p.demand, 0);
    let left = total;
    products = products.map((p, i) => { const demand = i === products.length - 1 ? left : Math.round((total * percents[i]) / 100); left -= demand; return { ...p, demand }; });
    understood.push(`Shared ${percents.join(" / ")} %`);
  } else if (products.length === 2 && percents.length === 1) products = setShare(products, products[0].id, percents[0]);
  return { products, ...(target ? { target } : {}), ...(height ? { height: height / 12 } : {}), understood, ignored: reads.flatMap((r) => r.ignored) };
}
