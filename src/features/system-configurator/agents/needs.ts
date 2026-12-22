/** The Analyser reading a sentence: what a person writes about their need ("4 levels, 22 ft clear height, 12 ft aisle,
 *  600 positions") becomes the requirements of the brief. Plain rules, English and French; no language model is called,
 *  so the same text always gives the same reading, and what was not understood is said rather than guessed. */
import type { Requirement } from "./pipeline.ts";

const IN = { in: 1, '"': 1, inch: 1, inches: 1, pouce: 1, pouces: 1, ft: 12, foot: 12, feet: 12, "'": 12, pied: 12, pieds: 12, m: 39.3700787, mm: 1 / 25.4, cm: 1 / 2.54 } as const;
const LB = { lb: 1, lbs: 1, pound: 1, pounds: 1, livres: 1, kg: 2.2046226 } as const;
const number = (text: string) => Number(text.replace(/[\s,](?=\d{3}\b)/g, "").replace(",", "."));
const UNIT = "(ft|feet|foot|pieds?|in|inch(?:es)?|pouces?|mm|cm|m|\"|')";
const inches = (value: string, unit: string) => number(value) * (IN[unit.toLowerCase() as keyof typeof IN] ?? 1);

export type Need = {
  requirements: Requirement[];
  clearHeightIn?: number;
  /** A loaded pallet described in the text, in inches and pounds. */
  pallet: { l?: number; w?: number; h?: number; wt?: number };
  floorPallets?: boolean;
  /** What was read, in words a person can check. */
  understood: string[];
  /** Pieces of the text that no rule recognised. */
  ignored: string[];
};

export function parseNeed(text: string): Need {
  const rest = { text: ` ${text} ` };
  const out: Need = { requirements: [], pallet: {}, understood: [], ignored: [] };
  /** Reads the first match of a pattern, and takes it out of the text so that no other rule reads it again. */
  const take = (pattern: RegExp) => {
    const m = pattern.exec(rest.text);
    if (m) rest.text = rest.text.slice(0, m.index) + " " + rest.text.slice(m.index + m[0].length);
    return m;
  };

  let m = take(new RegExp(`(?:clear(?:ance)?\\s*height|ceiling|hauteur(?:\\s*libre)?|building\\s*height)[\\s:=]*(?:of|is|de)?[\\s:=]*(\\d+(?:[.,]\\d+)?)\\s*${UNIT}`, "i")) ?? take(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${UNIT}\\s*(?:clear(?:ance)?(?:\\s*height)?|ceiling|de\\s*hauteur|high\\s*ceiling)`, "i"));
  if (m) {
    out.clearHeightIn = Math.round(inches(m[1], m[2]));
    out.understood.push(`Clear height ${out.clearHeightIn} in`);
  }

  m = take(new RegExp(`aisle[\\s:=]*(?:of|is|de)?[\\s:=]*(\\d+(?:[.,]\\d+)?)\\s*${UNIT}`, "i")) ?? take(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${UNIT}\\s*(?:wide\\s*)?(?:aisle|all[ée]e)`, "i")) ?? take(new RegExp(`all[ée]e[\\s:=]*(?:de)?[\\s:=]*(\\d+(?:[.,]\\d+)?)\\s*${UNIT}`, "i"));
  if (m) {
    const value = Math.round(inches(m[1], m[2]));
    out.requirements.push({ key: "aisle", value: value / 39.3700787, confirmed: true });
    out.understood.push(`Aisle ${value} in`);
  }

  m = take(/(\d[\d,\s]*)\s*(?:pallet\s*)?(?:positions?|emplacements?)/i);
  if (m) {
    const value = Math.round(number(m[1]));
    out.requirements.push({ key: "target", value, confirmed: true });
    out.understood.push(`${value} pallet positions`);
  }

  m = take(/(\d+)\s*(?:storage\s*|beam\s*|rack\s*)?(?:levels?|niveaux?|tiers?)(?:\s*high|\s*de\s*haut)?/i) ?? take(/(?:levels?|niveaux?)\D{0,6}(\d+)/i);
  if (m) {
    const value = Math.round(number(m[1]));
    out.requirements.push({ key: "levels", value, confirmed: true });
    out.understood.push(`${value} storage levels, the floor included`);
  }

  m = take(/(\d+)\s*[x×]\s*(\d+)(?:\s*[x×]\s*(\d+))?\s*(?:in|inch(?:es)?|pouces?|")?/i);
  if (m) {
    out.pallet.l = Number(m[1]);
    out.pallet.w = Number(m[2]);
    if (m[3]) out.pallet.h = Number(m[3]);
    out.understood.push(`Pallet ${m[1]} × ${m[2]}${m[3] ? ` × ${m[3]}` : ""} in`);
  }
  m = take(/(\d[\d,\s]*)\s*(lbs?|pounds?|livres|kg)\b/i);
  if (m) {
    out.pallet.wt = Math.round(number(m[1]) * LB[m[2].toLowerCase() as keyof typeof LB]);
    out.understood.push(`Pallet weight ${out.pallet.wt} lb`);
  }
  m = take(new RegExp(`(?:pallet\\s*)?(?:height|hauteur)\\D{0,8}(\\d+(?:[.,]\\d+)?)\\s*${UNIT}`, "i")) ?? take(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${UNIT}\\s*(?:high\\s*pallets?|de\\s*haut)`, "i"));
  if (m && !out.pallet.h) {
    out.pallet.h = Math.round(inches(m[1], m[2]));
    out.understood.push(`Pallet height ${out.pallet.h} in`);
  }

  if (take(/\b(?:no|without|sans|pas\s*de)\s*(?:pall?ettes?\s*)?(?:on\s*the\s*|au\s*)?(?:floor|sol)\b|\bfloor\s*pallets?\s*(?:no|off)\b/i)) {
    out.floorPallets = false;
    out.understood.push("No pallets on the floor");
  } else if (take(/\b(?:pallets?\s*on\s*the\s*floor|floor\s*pallets?|palettes?\s*au\s*sol)\b/i)) {
    out.floorPallets = true;
    out.understood.push("Pallets on the floor");
  }

  out.ignored = rest.text
    .split(/[,;.\n]+|\band\b|\bet\b/i)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter((part) => /[a-z0-9]/i.test(part) && part.replace(/[^a-z]/gi, "").length > 2 && !/^(?:with|avec|i\s*need|need|for|pour|a|an|the|le|la|of|de|high|haut|levels?)$/i.test(part));
  return out;
}
