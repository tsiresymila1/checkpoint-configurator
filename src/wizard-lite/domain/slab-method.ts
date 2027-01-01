import { rules } from "./rules.ts";
import type { Slab } from "./types.ts";

/** A first look at the posts of a rack on a concrete slab laid on the ground, by published methods. Static load only: no
 *  earthquake, forklift, curling, void or settlement, and no slab on piles. It sorts cases for the engineer; it is not a design.
 *
 *  - Bending under a post: Westergaard, as printed in ACI 360 and its courses, against the tensile strength in bending
 *    over a safety factor. Pounds, inches, psi; `k` of the ground in pci.
 *  - Two posts back to back closer than twice the thickness count as one load on a wider area: Concrete Society TR34, 3rd ed.
 *  - Punching: 0.27 of the strength in bending, half a thickness around the plate (Portland Cement Association). */
const POISSON = 0.15;

/** How far the slab spreads a load: the radius of relative stiffness (in). */
export const stiffness = (h: number, k: number, e: number) => ((e * h ** 3) / (12 * (1 - POISSON ** 2) * k)) ** 0.25;

/** The stress in bending (psi) under `load` (lb) on a round area of `area` (sq in). */
export function bending(load: number, area: number, h: number, k: number, e: number, at: "interior" | "edge" = "interior") {
  const a = Math.sqrt(area / Math.PI), b = a < 1.724 * h ? Math.sqrt(1.6 * a * a + h * h) - 0.675 * h : a,
    spread = 4 * Math.log10(stiffness(h, k, e) / b);
  return (load / h ** 2) * (at === "interior" ? 0.316 * (spread + 1.069) : 0.572 * (spread + 0.359));
}

/** What one post may carry (lb) with its twin behind it. */
function perPost(h: number, fc: number, k: number, side: number, gap: number, strength: number, factor: number, at: "interior" | "edge") {
  const one = side * side, r = Math.sqrt(one / Math.PI),
    // Never spread over more than the method allows: farther posts are taken as if they were at its limit.
    both = one + 2 * r * Math.min(gap, 2 * h),
    fr = strength * Math.sqrt(fc),
    bend = fr / factor / bending(2, both, h, k, 57000 * Math.sqrt(fc), at),
    punch = 0.27 * fr * 4 * (side + h) * h * (at === "edge" ? 0.5 : 1);
  return Math.min(bend, punch);
}

export type SlabLimits = {
  /** Under this a post looks fine, away from a joint and at a joint. */
  interior: number;
  joint: number;
  /** Over this the slab is unlikely to do; in between it is for an engineer to say. */
  study: number;
  /** What was not given and was assumed. */
  assumed: string[];
};

/** The limits of a slab of known thickness. Undefined when it is not known, or when the slab is not on the ground. */
export function slabLimits(slab: Slab): SlabLimits | undefined {
  const h = slab.thickness;
  if (!h || h < 4 || slab.support === "suspended") return undefined;
  const fc = slab.strength ?? rules.slabStrength.value, k = slab.ground ? rules.groundStiffness.value[slab.ground] : rules.groundUnknown.value, side = slab.plate ?? rules.basePlate.value, gap = rules.postsApart.value,
    { usual, least } = rules.slabSafety.value,
    limit = (s: { strength: number; factor: number }, at: "interior" | "edge") => perPost(h, fc, k, side, gap, s.strength, s.factor, at);
  return {
    interior: limit(usual, "interior"), joint: limit(usual, "edge"), study: limit(least, "interior"),
    assumed: [slab.strength ? "" : `${fc.toLocaleString("en-CA")} psi concrete`, slab.ground ? "" : "weak ground", slab.plate ? "" : `${side} × ${side} in base plates`, slab.support ? "" : "a slab on the ground"].filter(Boolean),
  };
}

export type SlabLook = "favourable" | "joints" | "study" | "unlikely";
export const lookAt = (post: number, l: SlabLimits): SlabLook => (post <= l.joint ? "favourable" : post <= l.interior ? "joints" : post <= l.study ? "study" : "unlikely");
