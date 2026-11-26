import { CRITERIA } from "./criteria.ts";

/** Which templates suit an operation: the answers of a visitor, the rules of each template, a score.
 *
 *  This is the engine of the client's Storage Solution Qualifier (docs/qualifier), with its rules turned into data
 *  (see Cond) so a manager can change them in the catalog. For a given template and answers the gates, the points
 *  and the sizing are the same as the original file's: tests/fit-engine.test.mjs runs both on the same briefs.
 *
 *  Three steps. 1. The unit loads ticked switch layers on (pallet storage, case/tote picking, each picking).
 *  2. A template is excluded when one of its gates is true. 3. The others start at 40, gain or lose the points of
 *  every rule that is true, and are kept between 0 and 100. Concepts take the best template of each layer. */

/** A condition written as data. `field` is a question of the guided search (or a derived figure).
 *  - { field } alone: the answer is yes / not 0. { field, op, value }: compared with a fixed value.
 *  - { field, op, other, times }: compared with another answer (times is a multiplier of that answer).
 *  - { all: [...] } every one, { any: [...] } at least one, { not } the opposite. */
export type Op = "<" | "<=" | ">" | ">=" | "==" | "!=";
export type Cond =
  | { all: Cond[] }
  | { any: Cond[] }
  | { not: Cond }
  | { field: string; op?: Op; value?: string | number | boolean; other?: string; times?: number };

export type Layer = "pallet" | "case" | "each";
export type Gate = { when: Cond; label: string; why: string };
export type Rule = { when: Cond; points: number; label: string; why: string };
/** What the engine needs of a template: where it sits, how fast it works and when it suits. */
export type Fit = {
  layer: Layer;
  /** 0 manual / static, 1 mechanized, 2 fully automated. */
  level: 0 | 1 | 2;
  /** Throughput of one resource (pallet moves/h for storage, order lines/h for picking). */
  rate: number;
  resource: string;
  /** Pallet layer only: pallet positions per m² per storage level, and the highest practical storage height (m). */
  density?: number;
  max_height?: number;
  gates: Gate[];
  rules: Rule[];
};
export type Template = { id: string; name: string; blurb?: string; fit: Fit };
export type Answers = Record<string, any>;

export const LAYERS: Record<Layer, { name: string; unit: string; active: (a: Answers) => boolean }> = {
  pallet: { name: "Pallet storage", unit: "pallet moves/hr", active: (a) => !!a.hPallet },
  case: { name: "Case / tote picking", unit: "lines/hr", active: (a) => !!(a.hCase || a.hTote) },
  each: { name: "Each picking", unit: "lines/hr", active: (a) => !!a.hEach },
};
export const LEVEL_NAME = ["Manual", "Mechanized", "Automated"] as const;
export const BASE_SCORE = 40;

/** Does a condition hold for these (derived) answers? Comparisons behave like the original JavaScript. */
export function holds(cond: Cond, d: Answers): boolean {
  if ("all" in cond) return cond.all.every((c) => holds(c, d));
  if ("any" in cond) return cond.any.some((c) => holds(c, d));
  if ("not" in cond) return !holds(cond.not, d);
  const left = d[cond.field];
  if (!cond.op) return !!left;
  const right: any = cond.other !== undefined ? d[cond.other] * (cond.times ?? 1) : cond.value;
  const a: any = left;
  switch (cond.op) {
    case "<": return a < right;
    case "<=": return a <= right;
    case ">": return a > right;
    case ">=": return a >= right;
    case "==": return a === right;
    case "!=": return a !== right;
  }
}

/** The answers plus what is computed from them: growth is applied to positions and to every peak rate. */
export function derive(answers: Answers): Answers {
  const g = 1 + (+answers.growth || 0) / 100;
  const d: Answers = { ...answers };
  d.g = g;
  d.pPosD = Math.round((+answers.pPos || 0) * g);
  d.ppSku = answers.pSkus > 0 ? answers.pPos / answers.pSkus : 0;
  d.pMoves = Math.round(((+answers.pIn || 0) + (+answers.pOut || 0)) * g);
  d.cLines = Math.round((+answers.cLines || 0) * g);
  d.eLines = Math.round((+answers.eLines || 0) * g);
  return d;
}

export type Sizing = { levels?: number; footprint?: number; resN: number; demand: number };
export type Hit = { points: number; label: string; why: string };
export type Scored = {
  template: Template;
  /** Why it is excluded (empty when it passes). */
  excluded: { label: string; why: string }[];
  hits: Hit[];
  /** 0–100. */
  score: number;
  /** Before the 0–100 limit: tells apart two templates that both reach 100. */
  raw: number;
  sizing: Sizing;
};

/** How many resources a demand needs (at least one), or 0 when the template has no rate. */
export const resourcesFor = (demand: number, rate: number) => (rate > 0 ? Math.max(1, Math.ceil(demand / rate)) : 0);
/** Storage levels that fit under the sprinklers for a pallet load height (m). */
export const levelsFor = (d: Answers, maxHeight: number) =>
  Math.max(1, Math.floor(Math.max(0, Math.min(d.H - 0.5, maxHeight)) / ((+d.pHeight || 1.5) + 0.25)));

export function size(t: Template, d: Answers): Sizing {
  const f = t.fit;
  if (f.layer === "pallet") {
    const levels = levelsFor(d, f.max_height ?? 0);
    const density = f.density ?? 0;
    const footprint = density > 0 ? d.pPosD / (density * levels) : 0;
    return { levels, footprint: Math.round(footprint), resN: resourcesFor(d.pMoves, f.rate), demand: d.pMoves };
  }
  const demand = f.layer === "case" ? d.cLines : d.eLines;
  return { resN: resourcesFor(demand, f.rate), demand };
}

// What applies to every template, whatever its own rules say.
const GLOBAL_GATES: { label: string; test: (f: Fit, d: Answers) => boolean }[] = [
  { label: "Technology level above the selected Automation ceiling", test: (f, d) => f.level > d.appetite },
  { label: "Low CAPEX tier and technology is fully automated (level 2)", test: (f, d) => f.level === 2 && d.budget === 0 },
];
const unused = (f: Fit, d: Answers) => (d.H - 0.5) - (f.max_height ?? 0);
export const GLOBAL_RULES: { label: string; points: number; why: string; test: (f: Fit, d: Answers) => boolean }[] = [
  { label: "Pallet layer: ≥ 4 m of clear height above the system’s max storage height", points: -10, why: "building cube left unused",
    test: (f, d) => f.layer === "pallet" && unused(f, d) >= 4 && unused(f, d) < 10 },
  { label: "Pallet layer: ≥ 10 m of clear height above the system’s max storage height", points: -20, why: "most of the building cube unused",
    test: (f, d) => f.layer === "pallet" && unused(f, d) >= 10 },
];
export const GLOBAL_GATE_LABELS = GLOBAL_GATES.map((g) => g.label);

export function score(t: Template, d: Answers): Scored {
  const f = t.fit;
  const excluded: Scored["excluded"] = [];
  for (const g of GLOBAL_GATES) if (g.test(f, d)) excluded.push({ label: g.label, why: "" });
  for (const g of f.gates) if (holds(g.when, d)) excluded.push({ label: g.label, why: g.why });
  const hits: Hit[] = f.rules.filter((r) => holds(r.when, d)).map((r) => ({ points: r.points, label: r.label, why: r.why }));
  for (const g of GLOBAL_RULES) if (g.test(f, d)) hits.push({ points: g.points, label: g.label, why: g.why });
  const raw = BASE_SCORE + hits.reduce((sum, h) => sum + h.points, 0);
  return { template: t, excluded, hits, raw, score: Math.max(0, Math.min(100, raw)), sizing: size(t, d) };
}

export type Concept = {
  key: "best" | "t0" | "t1" | "t2";
  name: string;
  sub: string;
  /** The template picked in each active layer (null when none passes the filters). */
  picks: Partial<Record<Layer, Scored | null>>;
  /** Average score of the picks. */
  avg: number;
  /** False when a layer has no template that passes. */
  ok: boolean;
  /** The points lost of 10 or more, in words: what to watch. */
  watch: string[];
};
export type Result = { d: Answers; layers: Partial<Record<Layer, Scored[]>>; concepts: Concept[] };

export type Options = {
  /** Order two templates with the same score by their score before the 0–100 limit (default). The original file
   *  keeps the order of its list instead. */
  rawTieBreak?: boolean;
};

export function evaluate(answers: Answers, templates: Template[], options: Options = {}): Result {
  const tieBreak = options.rawTieBreak ?? true;
  const d = derive(answers);
  const layers: Result["layers"] = {};
  for (const layer of Object.keys(LAYERS) as Layer[]) {
    if (!LAYERS[layer].active(answers)) continue;
    layers[layer] = templates
      .filter((t) => t.fit.layer === layer)
      .map((t) => score(t, d))
      .sort(
        (a, b) =>
          a.excluded.length - b.excluded.length || b.score - a.score || (tieBreak ? b.raw - a.raw : 0),
      );
  }
  return { d, layers, concepts: compose(layers, d) };
}

const TIERS = [
  { key: "best", name: "Best-fit concept", sub: "Highest-scoring option per layer within your filters" },
  { key: "t0", name: "Conventional concept", sub: "Manual / static storage only" },
  { key: "t1", name: "Mechanized concept", sub: "Up to semi-automated systems" },
  { key: "t2", name: "Automated concept", sub: "Up to full AS/RS & robotics" },
] as const;

/** One template per layer for each automation level the visitor allows. The best-fit concept is the top scorer of
 *  each layer; the others show the best option at each level, so conventional, mechanized and automated compare. */
export function compose(layers: Result["layers"], d: Answers): Concept[] {
  const seen = new Set<string>();
  const out: Concept[] = [];
  for (const tier of TIERS) {
    const max = tier.key === "best" ? d.appetite : tier.key === "t0" ? 0 : tier.key === "t1" ? 1 : 2;
    if (max > d.appetite) continue;
    const picks: Concept["picks"] = {};
    let ok = true;
    for (const layer of Object.keys(layers) as Layer[]) {
      const candidates = layers[layer]!.filter((x) => !x.excluded.length && x.template.fit.level <= max);
      if (tier.key === "t2" || tier.key === "t1") {
        // a system that really reaches the level of the tier, when it scores well enough
        const top = candidates.find((x) => x.template.fit.level === max && x.score >= 50);
        if (top) {
          picks[layer] = top;
          continue;
        }
      }
      if (!candidates.length) {
        ok = false;
        picks[layer] = null;
        continue;
      }
      picks[layer] = candidates[0];
    }
    const signature = Object.values(picks).map((p) => (p ? p.template.id : "-")).join("|");
    if (!Object.keys(picks).length || seen.has(signature)) continue;
    seen.add(signature);
    const found = Object.values(picks).filter((p): p is Scored => !!p);
    const avg = found.length ? Math.round(found.reduce((sum, p) => sum + p.score, 0) / found.length) : 0;
    const watch: string[] = [];
    for (const p of found) for (const h of p.hits) if (h.points <= -10) watch.push(`${p.template.name}: ${h.label} — ${h.why}`);
    out.push({ key: tier.key, name: tier.name, sub: tier.sub, picks, avg, ok, watch });
  }
  return out;
}

export const fitWord = (score: number) => (score >= 75 ? "Strong fit" : score >= 60 ? "Good fit" : score >= 45 ? "Possible" : "Weak");

/** The starting answers (every question at its default). */
export const startAnswers = (): Answers => Object.fromEntries(CRITERIA.map((c) => [c.id, c.def]));
