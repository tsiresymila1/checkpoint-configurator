import { formatFeet } from "../units.ts";
import { levelsFor, type Answers } from "./engine.ts";

const nf = (n: number) => Number(n).toLocaleString("en-CA");

/** What an answer means for the design, in a sentence, once growth is applied (shown under the question). */
export function note(id: string, d: Answers): string {
  switch (id) {
    case "pPos":
      return `Design capacity with growth: ${nf(d.pPosD)} positions.`;
    case "pSkus": {
      const per = d.ppSku;
      const kind = per <= 3 ? "selectivity-driven (selective / VNA)" : per < 6 ? "medium-depth lanes (double-deep, push-back)" : "deep lanes (drive-in, shuttle, flow)";
      return `Pallets per SKU: ${per.toFixed(1)} — ${kind}.`;
    }
    case "pOut":
      return `Peak pallet moves with growth: ${nf(d.pMoves)} / hour.`;
    case "cLines":
      return `Design peak ${nf(d.cLines)} lines/h.`;
    case "eLines":
      return `Design peak ${nf(d.eLines)} lines/h.`;
    case "H":
      return `Usable ≈ ${formatFeet(Math.max(0, d.H - 0.5))} under sprinklers → ${levelsFor(d, 11)} levels manual · ${levelsFor(d, 15)} VNA · ${levelsFor(d, 40)} crane AS/RS.`;
    case "growth":
      return `All positions and peak rates × ${d.g.toFixed(2)}.`;
    default:
      return "";
  }
}
