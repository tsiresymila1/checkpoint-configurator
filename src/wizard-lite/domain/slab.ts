import { bayShelves, layout, type Study } from "../../warehouse-study.ts";
import { rules } from "./rules.ts";
import { lookAt, slabLimits, type SlabLook } from "./slab-method.ts";
import type { Proposal, Slab } from "./types.ts";

const n = (v: number) => Math.round(v).toLocaleString("en-CA");

/** What the pallets put on the floor with this layout, in lb. Undefined while a pallet has no weight: nothing is assumed.
 *  The earthquake is for the engineer. */
export function floorLoads(study: Study) {
  if (!study.products.length || study.products.some((p) => p.demand && !p.weight)) return undefined;
  const weight = new Map(study.products.map((p) => [p.id, p.weight ?? 0])),
    bays = layout(study).bays;
  let post = 0, all = 0;
  for (const bay of bays) {
    const shelves = bayShelves(bay, study.products, study.system).slice(bay.from ?? 0),
      row = (id: string) => (weight.get(id) ?? 0) * bay.palletsAcross,
      raised = shelves.filter((s) => s.y > 0).reduce((sum, s) => sum + row(s.productId), 0);
    all += shelves.reduce((sum, s) => sum + row(s.productId) * bay.palletsDeep, 0);
    // A frame between two bays carries half of each: one bay, on its two posts.
    post = Math.max(post, raised / 2);
  }
  const zones = (study.zones ?? []).reduce((sum, z) => sum + z.width * z.length, 0),
    storage = Math.max(1, study.building.length * study.building.width - zones);
  return bays.length ? { post, average: all / storage } : undefined;
}

/** A method this rough gives hundreds of pounds, no more. */
const hundreds = (v: number) => n(Math.floor(v / 100) * 100);
const asked = (slab: Slab) => !!slab.postLimit || !!slab.areaLimit;
/** A post with the rack on it, against what the published method gives for this slab. */
function look(study: Study, slab: Slab) {
  const loads = floorLoads(study), limits = asked(slab) ? undefined : slabLimits(slab);
  return loads && limits ? { loads, limits, post: loads.post * (1 + rules.rackWeight.value) } : undefined;
}

/** The most levels, and the heaviest pallets on the levels there are, that stay within a limit. */
function most(study: Study, post: number, area = Infinity) {
  const loads = floorLoads(study)!, within = (l: { post: number; average: number }) => l.post <= post && l.average <= area,
    levels = Math.max(...layout(study).bays.map((b) => b.levels)),
    lower = within(loads) ? levels : Array.from({ length: Math.max(0, levels - 1) }, (_, i) => levels - 1 - i).find((cap) => {
      const got = floorLoads({ ...study, rows: study.rows?.map((r) => ({ ...r, levels: Math.min(r.levels ?? cap, cap), edits: undefined })), products: study.products.map((p) => ({ ...p, levels: Math.min(p.levels || cap, cap) })) });
      return got && within(got);
    }),
    heaviest = Math.floor((Math.max(...study.products.map((p) => p.weight ?? 0)) * Math.min(post / loads.post, area / loads.average)) / 50) * 50;
  return { levels, lower, heaviest };
}
const levelsOf = (v: number) => `${v} ${v > 1 ? "levels" : "level"}`;

/** What would stay within the limits given, or what the published method leaves: fewer levels, or lighter pallets. The engineer still
 *  confirms it. */
export function slabAdvice(study: Study, slab: Slab): string | undefined {
  const loads = floorLoads(study);
  if (loads && asked(slab)) {
    const post = slab.postLimit || Infinity, area = slab.areaLimit || Infinity;
    if (loads.post <= post && loads.average <= area) return undefined;
    const { levels, lower, heaviest } = most(study, post, area),
      out = [lower ? `up to ${levelsOf(lower)} with these pallets` : "", heaviest ? `${levels} levels with pallets of ${n(heaviest)} lb at most` : ""].filter(Boolean);
    return out.length ? `Within the slab limits given: ${out.join(", or ")}. An engineer confirms it.` : "No number of levels stays within the slab limits given.";
  }
  const seen = look(study, slab);
  if (!seen || lookAt(seen.post, seen.limits) === "favourable") return undefined;
  const own = 1 + rules.rackWeight.value, calm = most(study, seen.limits.interior / own).lower, far = most(study, seen.limits.study / own), more = far.lower;
  return `Preliminary, slab: ${[calm ? `up to ${levelsOf(calm)} with these pallets looks favourable away from the joints` : "no number of levels looks favourable with these pallets", more && more !== calm ? `up to ${levelsOf(more)} may do after an engineer's study` : "", far.heaviest && far.lower !== far.levels ? `${far.levels} levels would need pallets of about ${n(far.heaviest)} lb at most` : ""].filter(Boolean).join("; ")}.`;
}

const LOOKS: Record<SlabLook, string> = {
  favourable: "looks favourable",
  joints: "looks favourable away from the joints of the slab; a post near a joint is for an engineer",
  study: "an engineer has to study it",
  unlikely: "the slab is unlikely to be enough as it is; an engineer confirms it",
};

/** The floor against the limits somebody gave, or a first look by a published method when the thickness is known. That look never says yes
 *  or no in place of an engineer: the slab stays to be confirmed. */
export function slabCheck(study: Study, slab: Slab): { state: "ok" | "problem" | "unchecked"; detail: string } {
  const loads = floorLoads(study);
  if (!loads) return { state: "unchecked", detail: "Give the weight of every pallet to work out the load on the floor" };
  const said = `about ${n(loads.post)} lb under each post and ${n(loads.average)} lb per sqft on average, pallets only`;
  if (asked(slab)) {
    const over = [
      slab.postLimit && loads.post > slab.postLimit ? `${n(loads.post)} lb under a post, over the ${n(slab.postLimit)} lb given` : "",
      slab.areaLimit && loads.average > slab.areaLimit ? `${n(loads.average)} lb per sqft, over the ${n(slab.areaLimit)} given` : "",
    ].filter(Boolean);
    return over.length ? { state: "problem", detail: over.join("; ") } : { state: "ok", detail: `Within the limits given: ${said}. An engineer confirms the slab` };
  }
  const first = said[0].toUpperCase() + said.slice(1), seen = look(study, slab);
  if (slab.support === "suspended") return { state: "unchecked", detail: `${first}. A slab on piles or over another floor is for an engineer only` };
  if (!seen) return { state: "unchecked", detail: `${first}. Give the thickness of the slab, or what it can carry, or let an engineer confirm it` };
  const { limits } = seen;
  return { state: "unchecked", detail: `Preliminary: ${LOOKS[lookAt(seen.post, limits)]}. About ${n(seen.post)} lb under each post with the rack; for ${slab.thickness} in of concrete a published method suggests about ${hundreds(limits.interior)} lb, ${hundreds(limits.joint)} at a joint${limits.assumed.length ? `, assuming ${limits.assumed.join(", ")}` : ""}` };
}
/** In one word, for the screen where the slab is described. */
export const slabLook = (study: Study, slab: Slab) => { const seen = look(study, slab); return seen && lookAt(seen.post, seen.limits); };

/** A usual size of steel column for the height, until the builder gives the real one. */
export function proposeColumns(height: number): Proposal<{ columnWidth: number; columnDepth: number }> {
  const inches = rules.columnSize.value.find((x) => height <= x.upTo)!.inches;
  return {
    values: { columnWidth: inches / 12, columnDepth: inches / 12 },
    reason: `A working size for ${height} ft of clear height. It depends on the roof, the snow and the ground: the builder gives the real one.`,
    missing: [],
  };
}
