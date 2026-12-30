/** The Analyser reading a sentence: what a person writes about their need ("4 levels, 22 ft clear height, 12 ft aisle,
 *  600 positions") becomes the requirements of the brief. Plain rules, English and French; no language model is called,
 *  so the same text always gives the same reading, and what was not understood is said rather than guessed. */
import type { Requirement } from "./pipeline.ts";

const IN = { in: 1, '"': 1, inch: 1, inches: 1, pouce: 1, pouces: 1, ft: 12, foot: 12, feet: 12, "'": 12, pied: 12, pieds: 12, m: 39.3700787, mm: 1 / 25.4, cm: 1 / 2.54 } as const;
const LB = { lb: 1, lbs: 1, pound: 1, pounds: 1, livres: 1, kg: 2.2046226 } as const;
const number = (text: string) => Number(text.replace(/[\s,](?=\d{3}\b)/g, "").replace(",", "."));
const UNIT = "(ft|feet|foot|pieds?|inch(?:es)?|in|pouces?|mm|cm|m|\"|')";
/** 3000, 3,000 or 3 000. In "x 50, 2000 positions" the 50 is another figure. */
const COUNT = "(\\d{1,3}(?:[,\\s]\\d{3})+|\\d+)";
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

  m = take(new RegExp(`${COUNT}\\s*(?:pallet\\s*)?(?:positions?|emplacements?)`, "i"));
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
  m = take(new RegExp(`${COUNT}\\s*(lbs?|pounds?|livres|kg)\\b`, "i"));
  if (m) {
    out.pallet.wt = Math.round(number(m[1]) * LB[m[2].toLowerCase() as keyof typeof LB]);
    out.understood.push(`Pallet weight ${out.pallet.wt} lb`);
  }
  m = take(new RegExp(`(?:pallet\\s*)?(?:height|hauteur)\\D{0,8}(\\d+(?:[.,]\\d+)?)\\s*${UNIT}`, "i")) ?? take(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${UNIT}\\s*(?:high\\s*pallets?|de\\s*haut)`, "i"));
  if (m && !out.pallet.h) {
    out.pallet.h = Math.round(inches(m[1], m[2]));
    out.understood.push(`Pallet height ${out.pallet.h} in`);
  }

  if (take(/\b(?:no|without|sans|pas\s*de)\s*(?:pal+ett?es?\s*|pal+ets?\s*)?(?:on\s*the\s*|au\s*)?(?:floor|sol)\b|\bfloor\s*pallets?\s*(?:no|off)\b/i)) {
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

/** What the AI reading service answers: only figures that are written in the text, in inches and pounds. */
export type NeedReading = {
  clear_height_in: number | null;
  aisle_in: number | null;
  levels: number | null;
  positions: number | null;
  pallet_length_in: number | null;
  pallet_width_in: number | null;
  pallet_height_in: number | null;
  pallet_weight_lb: number | null;
  floor_pallets: boolean | null;
  understood: string[];
  ignored: string[];
  questions: string[];
};

/** The answer of the AI reading as the same `Need` the rules produce, so that both are drafted the same way. */
export function needFromReading(r: NeedReading): Need & { questions: string[] } {
  const out: Need & { questions: string[] } = { requirements: [], pallet: {}, understood: [...r.understood], ignored: [...r.ignored], questions: [...r.questions] };
  if (r.clear_height_in != null) out.clearHeightIn = Math.round(r.clear_height_in);
  if (r.aisle_in != null) out.requirements.push({ key: "aisle", value: r.aisle_in / 39.3700787, confirmed: true });
  if (r.positions != null) out.requirements.push({ key: "target", value: Math.round(r.positions), confirmed: true });
  if (r.levels != null) out.requirements.push({ key: "levels", value: Math.round(r.levels), confirmed: true });
  if (r.pallet_length_in != null) out.pallet.l = r.pallet_length_in;
  if (r.pallet_width_in != null) out.pallet.w = r.pallet_width_in;
  if (r.pallet_height_in != null) out.pallet.h = r.pallet_height_in;
  if (r.pallet_weight_lb != null) out.pallet.wt = Math.round(r.pallet_weight_lb);
  if (r.floor_pallets != null) out.floorPallets = r.floor_pallets;
  return out;
}
