import { bayShelves, layout, type Study } from "../../warehouse-study.ts";
import { rules } from "./rules.ts";
import type { Proposal, Slab } from "./types.ts";

const n = (v: number) => Math.round(v).toLocaleString("en-CA");

/** What the pallets put on the floor with this layout, in lb. Undefined while a pallet has no weight: nothing is assumed.
 *  The racks themselves, the earthquake and the thickness of the slab are for the engineer. */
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

/** What would stay within the limits given: fewer levels as they are, or lighter pallets on the same levels. The limits are only compared,
 *  never worked out: the engineer still confirms them. */
export function slabAdvice(study: Study, slab: Slab): string | undefined {
  const loads = floorLoads(study);
  if (!loads || (!slab.postLimit && !slab.areaLimit)) return undefined;
  const within = (l: { post: number; average: number }) => l.post <= (slab.postLimit || Infinity) && l.average <= (slab.areaLimit || Infinity);
  if (within(loads)) return undefined;
  const levels = Math.max(...layout(study).bays.map((b) => b.levels)),
    lower = Array.from({ length: Math.max(0, levels - 1) }, (_, i) => levels - 1 - i).find((most) => {
      const next = { ...study, rows: study.rows?.map((r) => ({ ...r, levels: Math.min(r.levels ?? most, most), edits: undefined })), products: study.products.map((p) => ({ ...p, levels: Math.min(p.levels || most, most) })) },
        got = floorLoads(next);
      return got && within(got);
    }),
    share = Math.min((slab.postLimit || Infinity) / loads.post, (slab.areaLimit || Infinity) / loads.average),
    heaviest = Math.floor((Math.max(...study.products.map((p) => p.weight ?? 0)) * share) / 50) * 50;
  const out = [lower ? `up to ${lower} ${lower > 1 ? "levels" : "level"} with these pallets` : "", heaviest ? `${levels} levels with pallets of ${n(heaviest)} lb at most` : ""].filter(Boolean);
  return out.length ? `Within the slab limits given: ${out.join(", or ")}. An engineer confirms it.` : "No number of levels stays within the slab limits given.";
}

/** The floor against the limits somebody gave. Without a limit it stays unchecked, whatever the thickness. */
export function slabCheck(study: Study, slab: Slab): { state: "ok" | "problem" | "unchecked"; detail: string } {
  const loads = floorLoads(study);
  if (!loads) return { state: "unchecked", detail: "Give the weight of every pallet to work out the load on the floor" };
  const said = `about ${n(loads.post)} lb under each post and ${n(loads.average)} lb per sqft on average, pallets only`;
  if (!slab.postLimit && !slab.areaLimit) return { state: "unchecked", detail: `${said[0].toUpperCase()}${said.slice(1)}. Give what the slab can carry, or let an engineer confirm it` };
  const over = [
    slab.postLimit && loads.post > slab.postLimit ? `${n(loads.post)} lb under a post, over the ${n(slab.postLimit)} lb given` : "",
    slab.areaLimit && loads.average > slab.areaLimit ? `${n(loads.average)} lb per sqft, over the ${n(slab.areaLimit)} given` : "",
  ].filter(Boolean);
  return over.length ? { state: "problem", detail: over.join("; ") } : { state: "ok", detail: `Within the limits given: ${said}. An engineer confirms the slab` };
}

/** A usual size of steel column for the height, until the builder gives the real one. */
export function proposeColumns(height: number): Proposal<{ columnWidth: number; columnDepth: number }> {
  const inches = rules.columnSize.value.find((x) => height <= x.upTo)!.inches;
  return {
    values: { columnWidth: inches / 12, columnDepth: inches / 12 },
    reason: `A working size for ${height} ft of clear height. It depends on the roof, the snow and the ground: the builder gives the real one.`,
    missing: [],
  };
}
