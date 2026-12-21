// @ts-nocheck
/** The parameters of the configurator, in the order they are decided: what the form shows, and what each agent may
 *  change. `owner` says whose decision a group is: the design (what the client asks and the layout) or engineering
 *  (what the structure needs: chosen by hand as an assumption until the engineering agent does). */
import { ANCHORS, BEAMS, BRACE_PAT, BRACE_SEC, CONNECTORS, ENNAT_H, GAUGES, GUARDS, ORGS, ORG_COLORS, PLATES, POST_PROFILES, STD_D, STD_H, STD_L } from "./catalog.ts";
import { barStyleChoices, braceConnChoices, braceSectionReason, isHybrid, safetyChoices, slotChoices, tieChoices } from "./compatibility.ts";
import { beamCap } from "../engineering/capacity.ts";
import { TIE_RATIO } from "../engineering/decisions.ts";

const nums = (a, u) => a.map((v) => [v, v + (u || "")]);
const fmt = (v) => Math.round(v).toLocaleString("en-US");

/** Built for a configuration `S` and its model `D`. */
const groups = (S, D) => [
  {
    g: "1. Bay & row",
    owner: "design",
    f: [
      { k: "bayType", t: "select", l: "Position of the bay in the row", o: [["middle", "Middle bay"], ["left", "Left end bay"], ["right", "Right end bay"]] },
      { k: "rowType", t: "seg", l: "Row configuration", o: [["single", "Single row"], ["b2b", "Back-to-back"]] },
      { k: "flue", t: "select", l: "Flue space between rows", o: nums([4, 6, 8, 10, 12], " in"), show: S.rowType === "b2b" },
    ],
  },
  {
    g: "2. Pallets & beam length",
    owner: "design",
    f: [
      { t: "skus", l: "SKUs" },
      { k: "orient", t: "select", l: "Pallet orientation", o: [["short", "Short side facing the aisle (standard in Canada)"], ["long", "Long side facing the aisle"]] },
      { k: "pallets", t: "seg", l: "Pallet positions per level", o: nums([1, 2, 3, 4]) },
      { k: "clr", t: "select", l: "Clearance between pallets / posts (minimum)", o: nums([3, 4, 5, 6], " in") },
      {
        k: "beamLen",
        t: "select",
        l: "Beam length",
        o: [["auto", `Auto – standard length (${D.autoLen} in)`], ...STD_L.map((v) => [v, v + " in"])],
        h:
          `Pallets need ${D.reqLen.toFixed(1)}". With a ${D.beamLen}" beam: post-to-pallet ${D.slotEnd.toFixed(1)}", between pallets ${D.slotGap.toFixed(1)}".` +
          (D.beamAdjusted ? " The length asked is too short and was raised." : ""),
      },
    ],
  },
  {
    g: "3. Levels & tunnel",
    owner: "design",
    f: [
      { k: "floorLoad", t: "seg", l: "Pallets on the floor (level 0)", o: [[true, "Yes"], [false, "No"]] },
      { k: "levels", t: "range", l: "Beam levels (above floor)", min: 1, max: 10, u: "levels", h: `Top beam at ${D.lv[D.B].top}".` },
      {
        k: "vClr",
        t: "select",
        l: "Lift-off clearance above the load",
        o: nums([4, 5, 6, 8, 10, 12], " in"),
        h: `Openings are raised to the next hole of the post (steps of ${D.pitch}"), so every beam sits on a multiple of ${D.pitch}".`,
      },
      { t: "levels", l: "Levels" },
      { t: "tunnels", l: "Tunnel (remove floor pallet positions)" },
    ],
  },
  {
    g: "4. Rack system & posts",
    owner: "engineering",
    f: [
      { k: "postType", t: "seg", l: "Frame steel", o: [["roll", "Roll form"], ["struct", "Structural"]], h: "Decides the connection, the bracing and the safety hardware below." },
      { k: "slot", t: "select", l: "Connection system", o: slotChoices(S) },
      {
        k: "profile",
        t: "select",
        l: "Post profile",
        o: POST_PROFILES[S.postType].map((p) => [p.id, p.custom ? "Custom…" : S.postType === "struct" ? `${p.id} channel (${p.w} × ${p.d} in)` : `${p.w} in × ${p.d} in`]),
        h: "Width seen from the aisle × depth across the frame.",
      },
      { t: "custom", l: "Custom post profile (w × d)", customKey: "profileCustom", h: "Inches: width seen from the aisle × depth across the frame.", show: S.profile === "custom" },
      {
        k: "gauge",
        t: "select",
        l: "Post gauge",
        o: GAUGES.map((g) => [g[0], `${g[0]} gauge (${g[1]}")`]),
        u: "in",
        seed: 0.09,
        h: "Custom: the wall thickness in inches.",
        show: S.postType === "roll",
      },
    ],
  },
  {
    g: "5. Upright frame",
    owner: "design",
    f: [
      {
        k: "topExt",
        t: "select",
        l: S.bayType === "middle" || S.endFrame === "same" ? "Top of the frame" : "Top of the other frame",
        o: [[0, "Flush with the top beam"], ...[6, 12, 18, 24].map((v) => [v, `${v} in above the top beam`])],
        u: "in",
        h:
          S.frameH !== "auto" && !D.frameHAdjusted
            ? `Height typed below: ${D.Hmid}" (${+(D.Hmid - D.lv[D.B].top).toFixed(1)} in above the top beam). Choosing here gives the height back to this rule.`
            : D.tie
              ? "A cross tie passes over the load, so the frames go up to it."
              : undefined,
      },
      {
        k: "endFrame",
        t: "select",
        l: "Row-end frame",
        o: [["same", "Same as the other frames"], ["load", "Up to the top of the load"], ["fixed", "A height of its own"]],
        show: S.bayType !== "middle",
        h: `Row-end frame: ${D.Hend}" – ${+(D.Hend - D.lv[D.B].top).toFixed(1)} in above the top beam; the load reaches ${+D.topOfLoad.toFixed(1)}".`,
      },
      { k: "endFrameH", t: "select", l: "Height of the row-end frame", o: STD_H.map((v) => [v, v + " in"]), show: S.bayType !== "middle" && S.endFrame === "fixed" },
      {
        k: "frameH",
        t: "select",
        l: S.bayType === "middle" || S.endFrame === "same" ? "Frame height" : "Height of the other frame",
        o: [["auto", `From the rule above (${D.endBay && S.endFrame !== "same" ? D.Hmid : D.autoH} in)`], ...STD_H.map((v) => [v, v + " in"])],
        h: D.Hmid < D.reqMid - 0.01 ? `⚠ Below the ${D.reqMid}" required.` : `Top beam ${D.lv[D.B].top}" · required ${D.reqMid}".`,
      },
      {
        k: "frameD",
        t: "select",
        l: "Frame depth",
        o: [["auto", `Auto (${D.autoD} in)`], ...STD_D.map((v) => [v, v + " in"])],
        h: `At most ${D.maxDp.toFixed(0)} in for the shallowest pallet (${D.palletDepthMin} in): it must rest on both beams.`,
      },
    ],
  },
  {
    g: "6. Beams & connectors",
    owner: "engineering",
    f: [
      { k: "beamType", t: "select", l: "Beam type", o: BEAMS, h: isHybrid(S) ? "Hybrid: the connector is the one of the post, welded to a beam of the other family." : undefined },
      {
        k: "beamSize",
        t: "select",
        listOnly: true, // the capacities are known for these heights only
        l: "Beam face height",
        o: [["auto", `Auto – size for load (${D.beamSize} in)`], ...nums([3, 4, 5, 6], " in")],
        h: `Pair load ${fmt(D.beamLoad)} lb.`,
      },
      {
        k: "beamCapacity",
        t: "select",
        l: "Capacity per pair of beams",
        o: [["auto", `Assumed (${fmt(beamCap(D.beamSize, D.beamLen))} lb)`], ...[3000, 4000, 5000, 6000, 8000].map((v) => [v, v + " lb"])],
        u: "lb",
        h: S.beamCapacity === "auto" ? "Not a maker's figure: enter the one of the load table." : "Figure taken from the maker's load table.",
      },
      { k: "connector", t: "info", l: "Connector (set by the posts)", o: CONNECTORS },
      { k: "safety", t: "select", l: "Beam lock", o: safetyChoices(S) },
    ],
  },
  {
    g: "7. Frame bracing",
    owner: "engineering",
    f: [
      { k: "brace", t: "select", l: "Brace pattern", o: BRACE_PAT, h: `${D.bl.hs.length} horizontals + ${D.bl.ds.length} diagonals per frame.` },
      { k: "braceSec", t: "select", l: "Brace section", o: Object.entries(BRACE_SEC).map(([k, v]) => [k, k === "custom" ? "Custom…" : v.l, braceSectionReason(S, k)]) },
      { t: "custom", l: "Custom brace section (w × h × wall)", customKey: "braceSecCustom", h: "Inches: web width × flange height × wall thickness.", show: S.braceSec === "custom" },
      { k: "braceConn", t: "seg", l: "Brace connection", o: braceConnChoices(S) },
      {
        k: "panel",
        t: "select",
        l: "Brace spacing (centre to centre)",
        o: [["auto", "Equal spaces (auto)"], ...nums([24, 30, 36, 42, 48, 60], " in")],
        h: `${D.bl.np} spaces of ${+D.bl.ph.toFixed(1)}" centre to centre${S.panel === "auto" ? "" : "; the top space takes what is left"}.`,
      },
    ],
  },
  {
    g: "8. Cross-aisle tie",
    owner: "engineering",
    f: [
      {
        k: "tie",
        t: "select",
        l: "Tie",
        o: tieChoices(S),
        h:
          S.rowType === "b2b"
            ? "Back-to-back rows hold each other: no tie."
            : `Top of load ${D.topOfLoad.toFixed(0)}" ÷ depth ${D.Dp}" = ${D.tieRatio.toFixed(1)} (rule: above ${TIE_RATIO}). ${D.tie ? "Tie over the load." : "No tie."}`,
      },
      { k: "aisle", t: "select", l: "Aisle width (tie span)", o: nums([72, 96, 108, 120, 132, 144, 168], " in"), show: D.tie },
    ],
  },
  {
    g: "9. Decking & accessories",
    owner: "design",
    f: [
      { k: "deckMount", t: "select", l: "Wire deck mounting", o: [["waterfall", "Waterfall – lip over the outside of the beam"], ["inside", "Drop-in – lip inside the beam"]] },
      {
        k: "deckW",
        t: "select",
        l: "Wire panel width",
        o: [["auto", `Auto (${D.deckW} in)`], ...nums([34, 46, 52, 58], " in")],
        u: "in",
        h: `Panels ${D.deckDepth}" deep × ${D.deckW}" wide, ${D.deckN} per bay level${D.deckPublished ? "" : " – not a published size"}.`,
      },
      { k: "barStyle", t: "select", l: "Safety bar type", o: barStyleChoices(S), show: D.lv.some((l) => l.deck === "bars") },
      { k: "organizer", t: "select", l: "Store organizer", o: ORGS, h: "Applies to the first beam level only" },
      { k: "orgCols", t: "select", l: "Organizer columns per bay", o: [["auto", "Auto (about one per 12 in)"], ...nums([4, 6, 8, 10, 12, 14, 16], "")], u: "columns", show: S.organizer !== "none" },
      {
        k: "orgRows",
        t: "select",
        l: "Organizer rows of bins",
        o: [["auto", "Auto (as many as fit)"], ...nums([2, 3, 4, 5, 6], "")],
        u: "rows",
        h: `Up to ${Math.max(1, Math.floor((D.lv[0].open - 8) / S.orgBinH))} rows fit under the first beam.`,
        show: S.organizer !== "none",
      },
      { k: "orgBinH", t: "select", l: "Organizer bin height", o: nums([8, 10, 12, 14, 16, 18], " in"), show: S.organizer !== "none" },
      { k: "orgColor", t: "select", l: "Organizer fabric colour", o: Object.keys(ORG_COLORS).map((c) => [c, c[0].toUpperCase() + c.slice(1)]), show: S.organizer !== "none" },
    ],
  },
  {
    g: "10. Base plates & anchors",
    owner: "engineering",
    f: [
      { k: "plate", t: "select", l: "Base plate type", o: Object.entries(PLATES).map(([k, v]) => [k, v.l]) },
      { k: "shims", t: "select", l: "Shims per base plate", o: nums([0, 1, 2, 3, 4, 5, 6, 8, 10]), u: "shims" },
      {
        k: "anchor",
        t: "select",
        l: "Anchor (default suggestion)",
        o: [...Object.entries(ANCHORS).map(([k, v]) => [k, v.l]), ["custom", "Custom…"]],
        h: `Min. embedment ${D.anchor.emb} · ${D.plate.n} anchors per plate · ${D.frames * 2 * D.plate.n} total.`,
      },
      { t: "custom", l: "Custom anchor (diameter × length × embedment)", customKey: "anchorCustom", h: "Inches. The embedment is the depth the anchor goes into the slab.", show: S.anchor === "custom" },
    ],
  },
  {
    g: "11. Post protection",
    owner: "design",
    f: [
      {
        k: "guard",
        t: "select",
        l: "End-of-row post guard",
        o: GUARDS.map(([v, l]) => [v, l, v !== "none" && S.bayType === "middle" ? "end bays only" : undefined]),
        h: S.guard === "ennat" ? `${D.guardModel.id} for a ${D.guardModel.upright} in upright: ${ENNAT_H} in high, ${D.guardModel.w} in wide, 6,000 lb reference impact.` : undefined,
      },
      { k: "guardH", t: "select", l: "Guard height", o: nums([12, 18, 24, 36, 42], " in"), show: S.guard !== "none" && S.guard !== "ennat" },
      { k: "guardWhere", t: "select", l: "Guard placement", o: [["ends", "Row-end frame, aisle-side post"], ["both", "Row-end frame, both posts"]], show: S.guard !== "none" },
    ],
  },
];

export function describeFields(S, D) {
  return groups(S, D).map((grp) => ({
    title: grp.g,
    owner: grp.owner,
    fields: grp.f.map((f) => ({
      key: f.k,
      type: f.t,
      label: f.l,
      options: f.o,
      value: f.t === "custom" ? S[f.customKey] : f.k ? S[f.k] : undefined,
      min: f.min,
      max: f.max,
      unit: f.u,
      customSeed: f.seed,
      hint: f.h,
      visible: f.show === undefined ? true : !!f.show,
      customKey: f.customKey,
      listOnly: f.listOnly,
      disabled: false,
    })),
  }));
}
