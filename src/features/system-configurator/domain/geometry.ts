// @ts-nocheck
/** The design model of a bay: every dimension and position worked out from the configuration and the products. */
import { ANCHORS, BRACE_SEC, DECK_DEPTHS, DECK_WIDTHS, GAUGES, PLATES, POST_PROFILES, STD_D, STD_L, ennatModel } from "./catalog.ts";
import { isHybrid, pitchOf } from "./compatibility.ts";
import { clamp } from "./config.ts";
import { beamCap } from "../engineering/capacity.ts";
import { TIE_CLEARANCE, needsTie, tieRatio } from "../engineering/decisions.ts";

/** `v` brought up to the next step of the post holes. */
export const onPitch = (v, pitch) => Math.ceil(v / pitch - 1e-6) * pitch;

export const prof = (S) => {
  if (S.profile === "custom")
    return {
      id: "custom",
      w: +S.profileCustom.w > 0 ? +S.profileCustom.w : 4,
      d: +S.profileCustom.d > 0 ? +S.profileCustom.d : 4,
      custom: 1,
    };
  return (
    POST_PROFILES[S.postType].find((p) => p.id === S.profile) ||
    POST_PROFILES[S.postType][0]
  );
};
/** The braces of a frame. A spacing that is chosen is kept to the inch, centre to centre: the top space takes what is
 *  left. On automatic the spaces are equal. */
export function braceLayout(H, g, pat, sel) {
  const y0 = 10,
    y1 = H - 6,
    span = y1 - y0;
  const nodes = [y0];
  let ph;
  if (sel === "auto") {
    const n = Math.max(1, Math.round(span / clamp(g * 1.1, 24, 60)));
    ph = span / n;
    for (let i = 1; i <= n; i++) nodes.push(y0 + i * ph);
  } else {
    ph = +sel;
    while (nodes[nodes.length - 1] + ph <= y1 + 1e-6) nodes.push(nodes[nodes.length - 1] + ph);
    if (y1 - nodes[nodes.length - 1] > 0.5) nodes.push(y1);
  }
  const np = nodes.length - 1;
  const hs = [],
    ds = [];
  nodes.forEach((y, i) => {
    if (pat !== "zig" || i === 0 || i === np) hs.push(y);
  });
  if (pat !== "ladder")
    for (let i = 0; i < np; i++) {
      if (pat === "x") {
        ds.push({ y0: nodes[i], y1: nodes[i + 1], dir: 1 });
        ds.push({ y0: nodes[i], y1: nodes[i + 1], dir: -1 });
      } else
        ds.push({
          y0: nodes[i],
          y1: nodes[i + 1],
          dir: pat === "hd-par" ? 1 : i % 2 ? -1 : 1,
        });
    }
  return { hs, ds, ph, np };
}
export function derive(S, SKUS) {
  const fallbackSku = {
    id: "(none)",
    name: "No SKU selected",
    l: 48,
    w: 40,
    h: 60,
    wt: 1500,
  };
  const withDims = (k) => {
    // The pallet and its load are one unit: both are turned so that the chosen side faces the aisle
    // (short side = standard in Canada). The footprint is the larger of the load and the pallet.
    const pl = k.palletL > 0 ? k.palletL : k.l,
      pwd = k.palletW > 0 ? k.palletW : k.w;
    const long = S.orient === "long";
    const loadA = long ? Math.max(k.l, k.w) : Math.min(k.l, k.w),
      loadB = long ? Math.min(k.l, k.w) : Math.max(k.l, k.w),
      palA = long ? Math.max(pl, pwd) : Math.min(pl, pwd),
      palB = long ? Math.min(pl, pwd) : Math.max(pl, pwd);
    return {
      ...k,
      pw: Math.max(loadA, palA),
      pd: Math.max(loadB, palB),
      // The pallet alone, turned like the unit: along the beams and in depth.
      palA,
      palB,
      // The unit is drawn in the orientation of the SKU Wizard and turned by 90 degrees when needed.
      turn: pl >= pwd !== long,
    };
  };
  const levelSkus = {};
  const activeSkus = [];
  for (let i = 0; i <= S.levels; i++) {
    const value = S.levelSkus[i];
    const ids = Array.isArray(value)
      ? value
      : Array.from({ length: S.pallets }, () => value || SKUS[0]?.id || "");
    const list = ids.map((id) =>
      withDims(SKUS.find((s) => s.id === id) || SKUS[0] || fallbackSku),
    );
    levelSkus[i] = list;
    if (i > 0 || S.floorLoad) activeSkus.push(...list);
  }
  const skus = activeSkus.length
    ? activeSkus.filter(
        (k, ix, arr) => arr.findIndex((x) => x.id === k.id) === ix,
      )
    : [withDims(SKUS[0] || fallbackSku)];
  const skusAt = (i) => levelSkus[i] || skus;
  const pwMax = Math.max(...skus.map((k) => k.pw)),
    pdMax = Math.max(...skus.map((k) => k.pd)),
    hMax = Math.max(...skus.map((k) => k.h)),
    wtMax = Math.max(...skus.map((k) => k.wt));
  const pitch = pitchOf(S);
  const p = prof(S),
    sx = p.w,
    sz = p.d,
    n = S.pallets,
    c = +S.clr;
  // Beam length is the clear opening between posts: n pallets + (n + 1) clearances.
  const reqLen = n * pwMax + (n + 1) * c;
  // Beams are made in standard lengths: the automatic one is the next that holds the pallets.
  const autoLen = STD_L.find((v) => v >= reqLen - 1e-6) ?? Math.ceil(reqLen / 12) * 12;
  const beamLenRaw = S.beamLen === "auto" ? autoLen : +S.beamLen;
  // A manual beam length shorter than required is silently enlarged; flag it.
  const beamAdjusted = S.beamLen !== "auto" && beamLenRaw + 1e-6 < reqLen;
  const beamLen = Math.max(beamLenRaw, reqLen);
  const clearOpen = beamLen;
  // Requested clearance is honoured when it fits; otherwise distribute equally.
  const gapsFor = (widths) => {
    const sum = widths.reduce((a, b) => a + b, 0);
    const extra = clearOpen - (sum + (n + 1) * c);
    if (extra >= -1e-9)
      return { between: c, end: c + Math.max(0, extra) / 2 };
    const between = Math.max(0, (clearOpen - sum) / (n + 1));
    return { between, end: between };
  };
  const offsetsFor = (widths) => {
    const { between, end } = gapsFor(widths);
    const xs = [];
    let at = end;
    for (let q = 0; q < n; q++) {
      xs.push(at + widths[q] / 2);
      at += widths[q] + between;
    }
    return xs;
  };
  const gov = gapsFor(Array(n).fill(pwMax));
  const slotGap = gov.between;
  const slotEnd = gov.end;
  const palletX = offsetsFor(
    Array.from({ length: n }, (_, q) => skus[q % skus.length].pw),
  );
  const levelPalletX = {};
  Object.keys(levelSkus).forEach((k) => {
    const i = +k;
    levelPalletX[i] = offsetsFor(
      Array.from({ length: n }, (_, q) => levelSkus[i][q % levelSkus[i].length].pw),
    );
  });
  const palletXAt = (i) => levelPalletX[i] || palletX;
  // A pallet must rest on both beams: the distance between the beams (frame depth minus the posts) can never be
  // greater than the depth of the shallowest pallet. A deeper frame is not allowed: it is brought back to the limit.
  const palletDepthMin = Math.min(...skus.map((k) => k.palB ?? k.pd));
  const maxDp = Math.max(2 * sz + 4, palletDepthMin + sz - 1);
  // Automatic: the standard depth for the deepest pallet, or the deepest standard one the shallowest pallet allows.
  const wanted = STD_D.find((v) => v >= pdMax - 2) || Math.ceil(pdMax);
  const deepest = [...STD_D].reverse().find((v) => v <= maxDp) || maxDp;
  const autoD = wanted <= maxDp ? wanted : deepest;
  const DpRequested = S.frameD === "auto" ? autoD : +S.frameD;
  const Dp = DpRequested > maxDp + 1e-6 ? deepest : DpRequested;
  const frameDAdjusted = S.frameD !== "auto" && DpRequested > maxDp + 1e-6; // only a chosen depth is brought back
  // Wire mesh panels: the published depth closest to the frame depth; the width that needs the fewest panels
  // (then the least waste) unless one is chosen. A width that is not published for this depth is flagged.
  const deckDepth = DECK_DEPTHS.reduce((best, d) => (Math.abs(d - Dp) < Math.abs(best - Dp) ? d : best), DECK_DEPTHS[0]);
  const deckSizes = DECK_WIDTHS[deckDepth];
  const deckBest = [...deckSizes].sort((a, b) => Math.ceil(clearOpen / a) - Math.ceil(clearOpen / b) || Math.ceil(clearOpen / a) * a - Math.ceil(clearOpen / b) * b || b - a)[0];
  const deckW = S.deckW === "auto" ? deckBest : +S.deckW;
  const deckN = Math.max(1, Math.ceil(clearOpen / deckW));
  const deckPublished = deckSizes.includes(deckW);
  const beamLoad = n * wtMax;
  let beamSize = S.beamSize;
  if (beamSize === "auto") {
    beamSize = [3, 4, 5, 6].find((s) => beamCap(s, beamLen) >= beamLoad) || 6;
  }
  beamSize = +beamSize;
  const bType = S.beamType;
  const beamH = beamSize,
    beamW = bType === "cchan" ? 2.5 : 2;
  const deckOf = (i) =>
    S.levelDeck[i] && S.levelDeck[i] !== "def" ? S.levelDeck[i] : S.deck;
  // The store organizer hangs from the first beam, in the floor level (level 0) under it.
  const orgOf = (i) => i === 0 && S.organizer !== "none";
  const B = S.levels;
  const lv = [];
  let s2 = 0;
  for (let i = 0; i <= B; i++) {
    // Every beam sits on a hole of the post: its top is a whole number of pitches, the opening is what that leaves.
    const holed = (wanted) => (i < B ? onPitch(s2 + wanted + beamH, pitch) - beamH - s2 : wanted);
    const levelOpenAuto = holed(Math.max(...(levelSkus[i] || []).map((k) => k.h), hMax) + +S.vClr);
    const open = S.levelOpen[i] > 0 ? holed(+S.levelOpen[i]) : levelOpenAuto;
    const L = {
      i,
      open,
      openAuto: levelOpenAuto,
      deck: i ? deckOf(i) : "none",
      org: orgOf(i),
      top: 0,
      under: 0,
      base: 0,
    };
    if (i > 0) {
      const prev = lv[i - 1];
      L.under = prev.nextUnder;
      L.top = prev.nextTop;
      // The pallet is always on top of the beam (a step beam too). The wire mesh has the same top level as the beam.
      // In-step bars sit inside the step, flush with the top of the beam; the others lie over it.
      const lift = L.deck === "wire" ? 0.1 : L.deck === "bars" && S.barStyle !== "instep" ? 1.0 : 0;
      L.base = L.top + lift;
    }
    if (i < B) {
      L.nextUnder = s2 + open;
      L.nextTop = L.nextUnder + beamH;
      s2 = L.nextTop;
    }
    lv.push(L);
  }
  // The frame ends `topExt` above the top beam (0 = flush). The row-end frame of a left or right bay may go up to the
  // top of the load instead, and a cross tie has to pass over the load.
  const topProduct = Math.max(...(levelSkus[B] || []).map((k) => k.h), 0);
  const topOfLoad = (B > 0 ? lv[B].base : 0) + topProduct;
  const tie = needsTie(S, topOfLoad, Dp);
  const fit = (r) => onPitch(r, pitch);
  const tieH = tie ? topOfLoad + TIE_CLEARANCE : 0;
  const reqMid = Math.max(s2 + +S.topExt, tieH);
  const endBay = S.bayType === "left" || S.bayType === "right";
  // the row-end frame: as the others, up to the top of the load, or at a height of its own (it still holds the top beam)
  const endFixed = endBay && S.endFrame === "fixed";
  const reqEnd = endBay && S.endFrame === "load" ? Math.max(reqMid, topOfLoad) : endFixed ? Math.max(s2, +S.endFrameH) : reqMid;
  const reqH = endBay ? reqEnd : reqMid;
  const autoH = fit(reqH);
  // A frame always holds its top beam: a lower height is raised, as a beam length too short is.
  const frameHAdjusted = S.frameH !== "auto" && +S.frameH < s2 - 1e-6;
  // A raised height is no longer a typed one: each frame then gets the height it needs itself.
  const byRule = S.frameH === "auto" || frameHAdjusted;
  const Hmid = byRule ? fit(reqMid) : +S.frameH;
  const Hend = endFixed ? reqEnd : byRule ? fit(reqEnd) : reqEnd > reqMid ? Math.max(Hmid, fit(topOfLoad)) : Hmid; // a typed height is the one of the other frames
  const H = byRule && endBay ? Math.max(Hmid, Hend) : Hmid;
  const b2b = S.rowType === "b2b",
    rows = b2b ? 2 : 1,
    flue = +S.flue;
  const gap = Dp - 2 * sz;
  const bl = braceLayout(H, gap, S.brace, S.panel);
  const tunnels = S.floorLoad ? S.tunnelBays.filter((i) => i < S.bays) : [];
  const rem = S.tunnelRemove === "all" ? n : Math.min(+S.tunnelRemove, n);
  const zmax = b2b ? Dp + flue / 2 : Dp / 2;
  const bsec =
    S.braceSec === "custom"
      ? {
          ...BRACE_SEC.custom,
          ...S.braceSecCustom,
          l: "Custom brace section",
          custom: 1,
        }
      : BRACE_SEC[S.braceSec] || BRACE_SEC.channel;
  return {
    skus,
    levelSkus,
    skusAt,
    pwMax,
    pdMax,
    hMax,
    wtMax,
    sx,
    sz,
    n,
    c,
    reqLen,
    autoLen,
    beamLenRaw,
    beamLen,
    beamAdjusted,
    clearOpen,
    slotGap,
    slotEnd,
    palletX,
    levelPalletX,
    palletXAt,
    guardModel: ennatModel(sx),
    deckDepth,
    deckW,
    deckN,
    deckPublished,
    autoD,
    Dp,
    DpRequested,
    maxDp,
    palletDepthMin,
    frameDAdjusted,
    beamLoad,
    beamSize,
    beamH,
    beamW,
    bType,
    lv,
    B,
    reqH,
    reqMid,
    topOfLoad,
    autoH,
    H,
    frameHAdjusted,
    Hmid,
    Hend,
    endBay,
    topProduct,
    b2b,
    rows,
    flue,
    gap,
    bl,
    tunnels,
    rem,
    zmax,
    openAuto: lv[0].openAuto,
    pitch,
    tie,
    // The two frames of the bay, left then right: the row-end one of an end bay can be taller.
    frameHeights: [S.bayType === "left" ? Hend : endBay ? Hmid : H, S.bayType === "right" ? Hend : endBay ? Hmid : H],
    tieRatio: tieRatio(topOfLoad, Dp),
    topOfLoad,
    hybrid: isHybrid(S),
    postThickness: S.postType === "struct" ? (p.t ?? 0.184) : (GAUGES.find((x) => x[0] === S.gauge)?.[1] ?? Number(S.gauge)),
    length: S.bays * (beamLen + sx) + sx,
    width: b2b ? 2 * Dp + flue : Dp,
    frames: (S.bays + 1) * rows,
    plate: PLATES[S.plate],
    anchor:
      S.anchor === "custom"
        ? { d: S.anchorCustom.d, l: `Custom anchor ${S.anchorCustom.d}" × ${S.anchorCustom.len}"`, emb: `${S.anchorCustom.emb}"` }
        : ANCHORS[S.anchor],
    bsec,
  };
}
export function plateDims(S, D) {
  const t = D.plate;
  const sx = D.sx,
    sz = D.sz;
  return S.plate === "A"
    ? { x: sx + 2, z: sz + 6, t: t.t, n: 2 }
    : S.plate === "B"
      ? { x: sx + 4.5, z: sz + 4.5, t: t.t, n: 4 }
      : { x: sx + 6, z: sz + 6, t: t.t, n: 4 };
}
export function posPerLevel(S, D, i) {
  if (i === 0) {
    if (!S.floorLoad || D.lv[0].org) return 0;
    return S.bays * D.n - D.tunnels.length * D.rem;
  }
  return S.bays * D.n;
}
/** The rows of bins of the store organizer that really hang under the first beam. */
export function organizerRows(S, D) {
  const fit = Math.max(1, Math.floor((D.lv[0].open - 8) / S.orgBinH));
  return S.orgRows === "auto" ? Math.min(6, fit) : Math.min(+S.orgRows, fit);
}
