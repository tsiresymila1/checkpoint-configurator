// @ts-nocheck
/** The model as plain data: what is saved with the project, exported, drawn in the report and read by the agents. */
/** The connector plate at the end of a beam: a tall clip-in plate with one lock on a roll-form post, a plate with two bolts
 *  on a structural one. */
import { connectorSpec } from "./connector.ts";

export const bracketOf = (S, D) => connectorSpec(S.slot, D.beamH, S.safety);

export function derivedModel(S, D) {
  const { skusAt, palletXAt, skus: allSkus, levelSkus: perLevel, ...data } = D; // helpers are not snapshot data
  // The snapshot is saved with the project (20,000 characters at most): the products are kept as identifiers,
  // never with the drawing of their units.
  const slim = (k) => ({ id: k.id, name: k.name, l: k.l, w: k.w, h: k.h, wt: k.wt });
  return {
    ...data,
    skus: allSkus.map(slim),
    levelSkus: Object.fromEntries(Object.entries(perLevel).map(([i, list]) => [i, list.map((k) => k.id)])),
    overall: { length: D.length, depth: D.width, height: D.H },
    beamLength: D.beamLen,
    frameDepth: D.Dp,
    beamSize: D.beamSize,
    estSteelLb: Math.round(D.steel),
    // What the side view of the PDF draws: the load of each level on its pallet, and the clearances.
    levelLoads: D.lv.map((l) => {
      const k = D.skusAt(l.i)?.[0];
      return k
        ? {
            level: l.i,
            name: k.name,
            palletH: k.palletType === "none" ? 0 : k.palletH > 0 ? k.palletH : 5.5,
            palletDepth: k.palB,
            loadDepth: k.pd,
            loadWidth: k.pw,
            palletLength: k.palA,
            palletType:
              k.palletType === "none" || k.palletType === "chep" || k.palletType === "chep-plastic"
                ? k.palletType
                : /plastic/i.test((k.name || "") + " " + (k.id || ""))
                  ? "chep-plastic"
                  : /chep/i.test((k.name || "") + " " + (k.id || ""))
                    ? "chep"
                    : "wood",
            wt: k.wt,
            loadH: k.h,
          }
        : null;
    }),
    postDepth: D.sz,
    postWidth: D.sx,
    // The bracket that fixes the beam to the frame, as in the 3D view: the C beam has 4 bolt holes and a bracket twice
    // the height of the beam, the other beams 2 holes and a bracket as high as the beam.
    bracket: bracketOf(S, D),
    palletGap: D.slotGap,
    palletToPost: D.slotEnd,
    levels: D.lv.map((l) => ({
      level: l.i,
      i: l.i,
      open: l.open,
      openAuto: l.openAuto,
      under: l.under,
      top: l.top,
      beamTop: l.top,
      base: l.base,
      deck: l.deck,
      org: l.org,
      organizer: l.org,
    })),
  };
}
