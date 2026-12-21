// @ts-nocheck
/** What the engineering rules say of a configuration: ok, warn or bad. Indicative until a real engine replaces it. */
import { DECK_WIDTHS } from "../domain/catalog.ts";
import { TIE_RATIO } from "./decisions.ts";
import { organizerRows } from "../domain/geometry.ts";
import { beamCap } from "./capacity.ts";

const fmt = (v) => Math.round(v).toLocaleString("en-US");

export function buildChecks(S, D, site = {}) {
  const c = [],
    add = (s, t) => c.push({ s, t });
  // What the building allows. Nothing is said when its clear height is not known.
  const clear = Number(site.clearHeightIn) || 0;
  if (clear && D.topOfLoad > clear + 0.01)
    add("bad", `Top of load ${D.topOfLoad.toFixed(1)}" is above the building clear height of ${clear}": it would hit the roof. Lower the beams or remove a level.`);
  else if (clear && D.H > clear + 0.01) add("bad", `Frame height ${D.H}" is above the building clear height of ${clear}".`);
  else if (clear) add("ok", `Top of load ${D.topOfLoad.toFixed(1)}" fits under the building clear height of ${clear}".`);
  if (S.anchor === "custom" && S.anchorCustom.emb > S.anchorCustom.len)
    add("bad", `Anchor embedment ${S.anchorCustom.emb}" is longer than the anchor (${S.anchorCustom.len}").`);
  if (D.frameHAdjusted)
    add("bad", `Frame height ${S.frameH}" cannot hold the top beam (${D.lv[D.B].top.toFixed(1)}"): raised to ${D.Hmid}".`);
  // A load taller than its opening goes through the beam above.
  for (let i = S.floorLoad ? 0 : 1; i < D.B; i++) {
    if (D.lv[i].org) continue;
    const load = Math.max(...D.skusAt(i).map((k) => k.h));
    if (D.lv[i].open < load - 1e-6)
      add("bad", `${i ? "Level " + i : "Floor"}: the ${D.lv[i].open.toFixed(1)}" opening is lower than its ${load}" load – it would hit the beam above.`);
  }
  if (D.lv[0].org && S.orgRows !== "auto" && +S.orgRows > organizerRows(S, D))
    add("warn", `Only ${organizerRows(S, D)} row(s) of ${S.orgBinH}" bins fit under the first beam (${S.orgRows} asked).`);
  if (D.beamAdjusted)
    add(
      "bad",
      `Pallets do not fit: ${D.n} pallet(s) of ${D.pwMax}" with ${D.c}" clearance need a ${D.reqLen.toFixed(1)}" beam; ${D.beamLenRaw.toFixed(1)}" is too short (calculated with ${D.beamLen.toFixed(1)}").`,
    );
  // a typed height is the one of the frames that are not the row end, which have their own rule
  const frameH = S.frameH === "auto" ? D.H : D.Hmid,
    need = S.frameH === "auto" ? D.reqH : D.reqMid;
  if (frameH < need - 0.01)
    add(
      "bad",
      `Frame height ${frameH}" is less than the ${need.toFixed(1)}" required for the selected levels / openings.`,
    );
  else
    add(
      "ok",
      `Frame height ${frameH}" covers all levels (required ${need.toFixed(1)}").`,
    );
  if (D.endBay && S.endFrame === "fixed" && D.Hend < D.topOfLoad - 0.01)
    add("warn", `The row-end frame (${D.Hend}") is lower than the top of the load (${D.topOfLoad.toFixed(1)}").`);
  // Stability of a single row: how high the load stands against how deep the frame is.
  const ratio = D.tieRatio.toFixed(1);
  if (S.rowType === "b2b") add("ok", `Top of load : frame depth = ${ratio} : 1 (back-to-back rows hold each other).`);
  else if (D.tieRatio <= TIE_RATIO) add("ok", `Top of load : frame depth = ${ratio} : 1, within the ${TIE_RATIO}:1 rule of thumb.`);
  else if (D.tie) add("warn", `Top of load : frame depth = ${ratio} : 1: cross-aisle tie over the load. To be validated by the seismic study.`);
  else add("bad", `Top of load : frame depth = ${ratio} : 1, above ${TIE_RATIO}:1 – this single row needs a cross-aisle tie or an engineered anchoring.`);
  const rated = S.beamCapacity !== "auto";
  const cap = rated ? S.beamCapacity : beamCap(D.beamSize, D.beamLen);
  add(
    D.beamLoad > cap ? "bad" : D.beamLoad > cap * 0.85 ? "warn" : "ok",
    `Beam pair load ${fmt(D.beamLoad)} lb vs ${rated ? "maker's" : "assumed"} capacity ${fmt(cap)} lb (${D.beamSize}" @ ${D.beamLen}").${rated ? "" : " Engineering to validate."}`,
  );
  if (!D.deckPublished && D.lv.some((l) => l.deck === "wire"))
    add("warn", `Wire mesh deck ${D.deckDepth}" × ${D.deckW}" is not a published size (${DECK_WIDTHS[D.deckDepth].join(", ")}" widths exist for ${D.deckDepth}" deep).`);
  if (S.guard === "ennat" && D.sx > 5.2)
    add("warn", `No ENNAT Rack Protector for a ${D.sx}" wide upright (PR80, PR100 and PR120 fit 3, 4 and 5 in uprights).`);
  if (D.frameDAdjusted)
    add(
      "bad",
      `Frame depth ${D.DpRequested}" is too deep for a ${D.palletDepthMin}" pallet: it would fall between the beams. The frame is brought back to ${D.Dp}" so that the pallet rests on both beams.`,
    );
  if (D.pdMax < D.Dp - D.sz + 1)
    add(
      "bad",
      `Pallet depth ${D.pdMax}" does not bridge the beams (${(D.Dp - D.sz).toFixed(1)}" c/c) – use a shallower frame or add decking.`,
    );
  // A pallet may stick out of the frame by 3 in each side (48 in deep on a 42 in frame).
  else if (D.pdMax > D.Dp + 6)
    add(
      "warn",
      `Pallet overhang ${((D.pdMax - D.Dp) / 2).toFixed(1)}" each side of the frame – exceeds the 3" typical limit.`,
    );
  else
    add(
      "ok",
      `Pallet depth ${D.pdMax}" bears on both beams (${D.Dp}" deep frame).`,
    );
  if (D.slotGap < 3 || D.slotEnd < 3)
    add(
      "bad",
      `Only ${Math.min(D.slotGap, D.slotEnd).toFixed(1)}" clearance between pallets or between a pallet and a post – at least 3" is required.`,
    );
  if (D.Dp - D.pdMax > 6)
    add(
      "bad",
      `Frame depth ${D.Dp}" does not match the ${D.pdMax}" pallet depth (${(D.Dp - D.pdMax).toFixed(0)}" too deep): the pallet would not sit on both beams.`,
    );
  if (D.hybrid) add("warn", `Hybrid: ${S.postType === "struct" ? "structural connector on a roll-form beam" : "roll-form connector on a structural beam"} – confirm with the maker.`);
  if (D.tunnels.length) {
    const h = D.lv[1].under;
    add(
      h < 96 ? "warn" : "ok",
      `Tunnel opening: ${D.clearOpen.toFixed(1)}" W × ${h.toFixed(1)}" H (bays ${D.tunnels.map((i) => i + 1).join(", ")}).`,
    );
  }
  if (D.tie)
    add(
      "ok",
      `Overhead ties across ${S.aisle}" aisle at frame tops (opposite row shown as ghost, not in BOM).`,
    );
  for (let i = 1; i <= D.B; i++) {
    if (D.lv[i].top > D.H + 0.01) {
      add(
        "bad",
        `Beam level ${i} (top ${D.lv[i].top.toFixed(1)}") exceeds frame height.`,
      );
      break;
    }
  }
  return c;
}
