// @ts-nocheck
/** The saved configuration: its defaults and the cleaning of whatever comes in (saves, forms, agents). */
import { ANCHORS, BRACE_PAT, BRACE_SEC, DECKS, GAUGES, GUARDS, ORGS, ORG_COLORS, PLATES, POST_PROFILES, BEAMS } from "./catalog.ts";
import { applyCompatibility } from "./compatibility.ts";

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const defOf = (a) => (a.find((x) => x[2]) || a[0])[0];
export const hasOpt = (a, v) => a.some((x) => x[0] === v);

export const DEF = {
  rowType: "single",
  bays: 1,
  flue: 6,
  tie: "auto",
  aisle: 120,
  skuIds: ["SKU-1001", "SKU-1002"],
  pallets: 2,
  orient: "short",
  clr: 4,
  levels: 2,
  vClr: 6,
  floorLoad: true,
  levelOpen: [],
  levelDeck: [],
  levelOrg: [],
  levelSkus: {},
  tunnelBays: [],
  tunnelRemove: "all",
  frameH: "auto",
  frameD: 42,
  brace: "zig",
  panel: "auto",
  braceSec: "channel",
  braceSecCustom: { w: 1.625, h: 1.625, lbin: 0.125 },
  braceConn: "welded",
  postType: "roll",
  profile: "3.25x3",
  profileCustom: { w: 4, d: 4 },
  gauge: "14",
  slot: "redirack",
  plate: "B",
  shims: 2,
  anchor: "w50",
  anchorCustom: { d: 0.625, len: 6, emb: 4 },
  beamType: "box",
  beamSize: "auto",
  beamCapacity: "auto",
  beamLen: "auto",
  connector: "clip",
  safety: "drop",
  deck: "wire",
  deckMount: "waterfall",
  deckW: "auto",
  barStyle: "universal",
  deckVer: 2,
  rulesVer: 3,
  organizer: "none",
  orgCols: "auto",
  orgRows: "auto",
  orgBinH: 12,
  orgColor: "grey",
  bayType: "middle",
  topExt: 6,
  endFrame: "same",
  guard: "none",
  guardH: 18,
  guardWhere: "ends",
};

/** A saved or proposed configuration laid over the defaults, the older saves brought up to the current rules. */
export function migrate(saved) {
  const S = Object.assign(structuredClone(DEF), structuredClone(saved || {}));
  if (!saved || !Object.keys(saved).length) return S;
  // Saved before wire mesh became the default deck of every level.
  if (saved.deckVer !== 2) {
    S.levelDeck = [];
    S.deck = "wire";
  }
  // Saved before the tie was decided by the rules, "no tie" being only the default then.
  if (!(saved.rulesVer >= 3)) {
    if (S.tie === "none") S.tie = "auto";
    if (S.slot === "readyrack") S.slot = "redirack";
    const channel = { "3x3": "C3", "4x3": "C4", "4x4": "C4", "5x4": "C5", "6x4": "C6", "6x6": "C6" };
    if (S.postType === "struct" && channel[S.profile]) S.profile = channel[S.profile];
  }
  S.deckVer = 2;
  S.rulesVer = 3;
  return S;
}

/** A product whose code was changed in the SKU Wizard stays assigned: the configuration remembers which product each
 *  code stood for. */
export function followRenamed(S, SKUS) {
  const refs = S.skuRefs || {};
  const now = (id) => {
    if (!id || SKUS.some((k) => k.id === id) || !refs[id]) return id;
    return SKUS.find((k) => k.ref === refs[id])?.id ?? id;
  };
  if (Array.isArray(S.skuIds)) S.skuIds = S.skuIds.map(now);
  for (const [k, v] of Object.entries(S.levelSkus || {})) S.levelSkus[k] = Array.isArray(v) ? v.map(now) : now(v);
}
export function rememberRefs(S, SKUS) {
  const used = [...S.skuIds, ...Object.values(S.levelSkus).flat()];
  const refs = Object.fromEntries(SKUS.filter((k) => k.ref && used.includes(k.id)).map((k) => [k.id, k.ref]));
  if (Object.keys(refs).length) S.skuRefs = refs;
}
/** The SKUs added by hand are saved in the configuration: they join the list again when it is opened. */
export function addSavedSkus(S, SKUS) {
  S.customSkus = (Array.isArray(S.customSkus) ? S.customSkus : []).filter((k) => k?.id && k.l > 0 && k.w > 0 && k.h > 0);
  for (const k of S.customSkus) if (!SKUS.some((q) => q.id === k.id)) SKUS.push({ ...k });
}
export function normalize(S, SKUS) {
  addSavedSkus(S, SKUS);
  followRenamed(S, SKUS);
  S.bays = 1;
  delete S.bayMode;
  S.levels = clamp(Math.round(+S.levels || 1), 1, 10);
  S.pallets = clamp(Math.round(+S.pallets || 2), 1, 4);
  // Any clearance can be typed; 4 in is only the default (the checks warn when it is small).
  S.clr = Number.isFinite(+S.clr) && +S.clr >= 0 && S.clr !== "" ? +S.clr : 4;
  S.vClr = Math.max(4, Math.round(+S.vClr || 4));
  if (S.panel !== "auto") S.panel = Math.max(20, Math.round(+S.panel || 24));
  if (!hasOpt(BRACE_PAT, S.brace)) S.brace = "zig";
  if (!Object.keys(BRACE_SEC).includes(S.braceSec)) S.braceSec = "channel";
  if (!Object.keys(PLATES).includes(S.plate)) S.plate = "B";
  if (!hasOpt(DECKS, S.deck)) S.deck = "none";
  if (!["waterfall", "inside"].includes(S.deckMount)) S.deckMount = "waterfall";
  if (S.deckW !== "auto") S.deckW = Number(S.deckW) > 0 ? Number(S.deckW) : "auto";
  if (S.organizer === "bins" || S.organizer === "shelf") S.organizer = "hanging"; // the two older kits
  if (!hasOpt(ORGS, S.organizer)) S.organizer = "none";
  if (S.orgCols !== "auto") S.orgCols = Number(S.orgCols) >= 1 ? Math.round(Number(S.orgCols)) : "auto";
  if (S.orgRows !== "auto") S.orgRows = Number(S.orgRows) >= 1 ? Math.round(Number(S.orgRows)) : "auto";
  S.orgBinH = Number(S.orgBinH) >= 4 ? Number(S.orgBinH) : 12;
  if (!ORG_COLORS[S.orgColor]) S.orgColor = "grey";
  if (!["middle", "left", "right"].includes(S.bayType)) S.bayType = "middle";
  S.topExt = Number.isFinite(+S.topExt) && S.topExt !== "" && +S.topExt >= 0 ? +S.topExt : 6;
  if (S.guard === "inat") S.guard = "ennat"; // the first name of the end-of-row protector
  if (!hasOpt(GUARDS, S.guard)) S.guard = "none";
  // End-of-row protectors only exist on a left or right bay.
  if (S.bayType === "middle") S.guard = "none";
  if (!["ends", "all", "both"].includes(S.guardWhere)) S.guardWhere = "ends";
  if (!["single", "b2b"].includes(S.rowType)) S.rowType = "single";
  if (!["auto", "none", "overhead"].includes(S.tie)) S.tie = "auto";
  if (!["same", "load", "fixed"].includes(S.endFrame)) S.endFrame = "same";
  S.endFrameH = Number(S.endFrameH) > 0 ? Number(S.endFrameH) : 240;
  if (!["long", "short"].includes(S.orient)) S.orient = "long";
  if (!hasOpt(BEAMS, S.beamType)) S.beamType = "box";
  if (S.anchor !== "custom" && !Object.keys(ANCHORS).includes(S.anchor)) S.anchor = "w50";
  const ac = S.anchorCustom || {};
  S.anchorCustom = {
    d: +ac.d > 0 ? +ac.d : 0.625,
    len: +ac.len > 0 ? +ac.len : 6,
    emb: +ac.emb > 0 ? +ac.emb : 4,
  };
  if (!["roll", "struct"].includes(S.postType)) S.postType = "roll";
  // A wall thickness of one's own (inches) is kept as a number; otherwise the gauge is one of the list.
  if (!(typeof S.gauge === "number" && S.gauge > 0) && !GAUGES.find((x) => x[0] === S.gauge)) S.gauge = defOf(GAUGES);
  if (!["roll", "struct"].includes(S.postType)) S.postType = "roll";
  const pp = POST_PROFILES[S.postType];
  if (!pp.find((p) => p.id === S.profile))
    S.profile = (pp.find((p) => p.def) || pp.find((p) => !p.custom) || pp[0]).id;
  applyCompatibility(S);
  // Any beam length can be typed (a number or text such as "100"); it is kept as a number.
  if (S.beamLen !== "auto") S.beamLen = Number(S.beamLen) > 0 ? Number(S.beamLen) : "auto";
  if (S.beamCapacity !== "auto") S.beamCapacity = Number(S.beamCapacity) > 0 ? Number(S.beamCapacity) : "auto";
  if (
    S.beamSize !== "auto" &&
    ![3, 4, 5, 6].includes(+S.beamSize)
  )
    S.beamSize = "auto";
  if (S.frameH !== "auto" && !(Number(S.frameH) > 0)) S.frameH = "auto";
  if (S.frameD !== "auto" && !(Number(S.frameD) > 0)) S.frameD = "auto";
  S.shims = Math.max(0, Math.round(+S.shims || 0));
  S.guardH = Math.max(6, Math.round(+S.guardH || 18));
  const bc = S.braceSecCustom || {};
  S.braceSecCustom = {
    w: +bc.w > 0 ? +bc.w : 1.625,
    h: +bc.h > 0 ? +bc.h : 1.625,
    lbin: +bc.lbin > 0 ? +bc.lbin : 0.125,
  };
  const pc = S.profileCustom || {};
  S.profileCustom = {
    w: +pc.w > 0 ? +pc.w : 4,
    d: +pc.d > 0 ? +pc.d : 4,
  };
  S.levelOpen = S.levelOpen || [];
  for (let i = 0; i <= S.levels; i++) {
    const v = S.levelOpen[i];
    S.levelOpen[i] = v != null && +v > 0 ? Math.max(12, +v) : null;
  }
  // Wire mesh is the default deck of every level; a level set to another deck keeps it.
  S.levelDeck = (S.levelDeck || []).map((d) =>
    d && d !== "def" && hasOpt(DECKS, d) ? d : null,
  );
  S.levelOrg = S.levelOrg || [];
  const defaultSkuId = SKUS[0]?.id || "";
  const ls = { ...S.levelSkus };
  const known = (id) => SKUS.some((k) => k.id === id);
  for (let i = 0; i <= S.levels; i++) {
    // A level never keeps a product that is not in the list (removed from the SKU Wizard, or a demo product).
    let v = ls[i];
    if (Array.isArray(v)) v = v.some(known) ? v.map((id) => (known(id) ? id : v.find(known))) : null;
    else if (v && !known(v)) v = null;
    if (Array.isArray(v)) {
      const ids = v.filter((id) => !!id);
      while (ids.length < S.pallets) ids.push(ids[0] ?? defaultSkuId);
      ls[i] = ids.slice(0, S.pallets);
    } else if (v) ls[i] = v;
    else {
      // A level added later continues the turn of the selected products (level 1 the first, level 2 the second...).
      const turn = (Array.isArray(S.skuIds) ? S.skuIds : []).filter((id) => SKUS.some((k) => k.id === id));
      const at = Math.max(0, i - (S.floorLoad ? 0 : 1));
      ls[i] = turn.length ? turn[at % turn.length] : defaultSkuId;
    }
  }
  Object.keys(ls).forEach((k) => {
    const i = +k;
    if (!Number.isInteger(i) || i < 0 || i > S.levels) delete ls[i];
  });
  S.levelSkus = ls;
  if (!Array.isArray(S.skuIds) || !S.skuIds.length) {
    S.skuIds = Array.from(new Set(Object.values(ls).filter(Boolean)));
  }
  S.skuIds = S.skuIds.filter((id) => SKUS.some((k) => k.id === id));
  if (!S.skuIds.length && SKUS[0]) S.skuIds = [SKUS[0].id];
  rememberRefs(S, SKUS);
  S.tunnelBays = (S.tunnelBays || []).filter(
    (i, ix, a) =>
      Number.isInteger(+i) && +i >= 0 && +i < S.bays && a.indexOf(i) === ix,
  );
  if (!S.floorLoad) S.tunnelBays = [];
  S.tunnelRemove = S.tunnelRemove === "all" ? "all" : String(clamp(Math.round(+S.tunnelRemove || 1), 1, S.pallets));
}
