// @ts-nocheck
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { chepWoodPalletParts, chepPlasticPalletParts, palletBoards, palletStyleOf } from "../../pallet-load.ts";
import { packagingTexture } from "../../packaging-textures.ts";
import { PALETTE } from "./palette.ts";
import { createBagGeometry, createToteGeometry } from "../../pallet-geometry.ts";

import { PITCH, addLevel, moveBeam, removeLevel } from "./level-edit.ts";
import { AXES, REACH, SNAP_NAME, axisOf, inferAxis, levelWith, offSegment, onAxis, onSegment, rankSnaps } from "./measure-snap.ts";

export type FieldDescriptor = {
  listOnly?: boolean;
  key?: string;
  type: "seg" | "select" | "range" | "skus" | "levels" | "tunnels" | "custom";
  label: string;
  options?: Array<[string | number | boolean, string]>;
  value?: any;
  min?: number;
  max?: number;
  unit?: string;
  customSeed?: number;
  hint?: string;
  visible: boolean;
  customKey?: string; // for type "custom": which key in config holds {w,d} or {w,h,lbin}
  disabled?: boolean;
};
export type GroupDescriptor = { title: string; fields: FieldDescriptor[] };
export type Part = { type: "beam" | "deck" | "load" | "frame" | "guard"; level: number; pos?: number };
export type Selection = Part & {
  x: number;
  y: number;
  top: number;
  opening: number;
  deck: string;
  skus: string[];
  levels: number;
  frame: number;
};
export type ConfiguratorSnapshot = {
  selection: Selection | null;
  history: { undo: boolean; redo: boolean };
  config: any;
  skus: any[];
  derived: any;
  bom: any[];
  checks: Array<{ s: string; t: string }>;
  groups: GroupDescriptor[];
  summary: { positions: number; bayLoad: number; stat: string };
  measure: {
    active: boolean;
    snap: boolean;
    help: string;
    list: Array<{ i: number; text: string; delta: string }>;
  };
  visibility: { loads: boolean; dims: boolean; tags: boolean };
};
export interface ConfiguratorEngine {
  getSnapshot(): ConfiguratorSnapshot;
  subscribe(fn: (s: ConfiguratorSnapshot) => void): () => void;
  setConfig(c: any): void;
  setField(key: string, value: any): void;
  setCustomValue(key: string, value: any): void;
  setLevelOpen(i: number, value: number | null): void;
  setLevelDeck(i: number, value: string): void;
  setLevelOrg(i: number, value: boolean): void;
  setLevelSku(i: number, skuId: string): void;
  setLevelSkuPositions(i: number, skuIds: string[]): void;
  toggleSku(id: string): void;
  addCustomSku(sku: any): void;
  removeCustomSku(id: string): void;
  setSkus(skus: any[]): void;
  toggleTunnel(i: number): void;
  setTunnelRemove(v: string): void;
  reset(): void;
  setTheme(t: "light" | "dark"): void;
  view(v: "iso" | "front" | "side" | "top" | "fit"): void;
  setVisibility(k: "loads" | "dims" | "tags", on: boolean): void;
  setMeasure(on: boolean): void;
  setSnap(on: boolean): void;
  clearMeasure(): void;
  removeMeasure(i: number): void;
  getExport(): any;
  /** The configuration and its derived model for a saved configuration, without showing it. */
  describeConfig(c: any): { config: any; derived: any };
  exportGLB(onError?: () => void): void;
  /** Editing in the 3D view. */
  select(part: Part | null): void;
  /** The part drawn under a point of the screen, for the right-click menu. */
  pickAt(clientX: number, clientY: number): Part | null;
  moveLevel(level: number, delta: number): void;
  setLevelTop(level: number, top: number): void;
  insertLevel(level: number): void;
  deleteLevel(level: number): void;
  setLoadSku(level: number, position: number | null, skuId: string): void;
  removeFloorLoads(): void;
  setFrameHeight(height: number): void;
  undo(): void;
  redo(): void;
  dispose(): void;
}

export function createConfiguratorEngine(root: HTMLElement): ConfiguratorEngine {
  /* =====================================================================
   CATALOG  (all units: inches / lb)
   ===================================================================== */
  const STD_H = [];
  for (let h = 72; h <= 432; h += 12) STD_H.push(h);
  const STD_D = [24, 30, 36, 42, 44, 48, 54, 60, 66, 72, 84, 96];
  const STD_L = [
    72, 84, 90, 96, 102, 108, 114, 120, 126, 132, 138, 144, 156, 168, 180, 192,
    204, 216,
  ];

  let SKUS = [
    {
      id: "SKU-1001",
      name: "Ambient grocery – GMA pallet",
      l: 48,
      w: 40,
      h: 60,
      wt: 1800,
    },
    {
      id: "SKU-1002",
      name: "Beverage cases – tall load",
      l: 48,
      w: 40,
      h: 72,
      wt: 2200,
    },
    {
      id: "SKU-1003",
      name: "Euro pallet – light goods",
      l: 47.2,
      w: 31.5,
      h: 54,
      wt: 1100,
    },
    {
      id: "SKU-1004",
      name: "Drum pallet (4 drums)",
      l: 48,
      w: 48,
      h: 48,
      wt: 2800,
    },
    {
      id: "SKU-1005",
      name: "Display half-pallet",
      l: 24,
      w: 40,
      h: 42,
      wt: 700,
    },
  ];

  const POST_PROFILES = {
    roll: [
      { id: "3x2", w: 3, d: 2 },
      { id: "3x3", w: 3, d: 3 },
      { id: "3.25x3", w: 3.25, d: 3, def: 1, brand: "Ready Rack" },
      { id: "3.5x3", w: 3.5, d: 3 },
      { id: "4x3", w: 4, d: 3 },
      { id: "4x4", w: 4, d: 4 },
      { id: "5x3", w: 5, d: 3 },
      { id: "6x3", w: 6, d: 3 },
      { id: "custom", w: 4, d: 4, custom: 1 },
    ],
    struct: [
      { id: "3x3", w: 3, d: 3 },
      { id: "4x3", w: 4, d: 3 },
      { id: "4x4", w: 4, d: 4, def: 1 },
      { id: "5x4", w: 5, d: 4 },
      { id: "6x4", w: 6, d: 4 },
      { id: "6x6", w: 6, d: 6 },
      { id: "custom", w: 4, d: 4, custom: 1 },
    ],
  };
  const GAUGES = {
    roll: [
      ["15", 0.0673],
      ["14", 0.0747, 1],
      ["13", 0.0897],
      ["12", 0.1046],
      ["11", 0.1196],
      ["10", 0.1345],
      ["7", 0.1793],
    ],
    struct: [
      ["0.125", 0.125],
      ["0.1875", 0.1875, 1],
      ["0.25", 0.25],
      ["0.3125", 0.3125],
    ],
  };
  const SLOTS = {
    roll: [
      ["readyrack", "Ready Rack style (2 in pitch)"],
      ["teardrop", "Teardrop (2 in pitch)"],
      ["keyhole", "Keyhole / slotted"],
      ["double", "Double-slot"],
    ],
    struct: [
      ["bolted", "Punched bolt holes (bolted)"],
      ["teardrop", "Teardrop (2 in pitch)"],
    ],
  };
  const BRACE_PAT = [
    ["hd-zig", "Horizontal + diagonal – alternating (zig-zag)"],
    ["hd-par", "Horizontal + diagonal – parallel"],
    ["zig", "Diagonal only (continuous zig-zag)"],
    ["x", "Double diagonal (X) + horizontals"],
    ["ladder", "Horizontal only (ladder)"],
  ];
  const BRACE_SEC = {
    channel: {
      l: 'Roll-formed channel 1-5/8"',
      w: 1.625,
      h: 1.625,
      lbin: 0.125,
    },
    angle: { l: "Structural angle L1.5×1.5×3/16", w: 1.5, h: 1.5, lbin: 0.17 },
    tube: { l: 'Square tube 1"×1"×14ga', w: 1, h: 1, lbin: 0.1 },
    round: { l: 'Round tube 1-1/4" × 14ga', w: 1.25, h: 1.25, lbin: 0.11 },
    custom: { l: "Custom brace section", w: 1.625, h: 1.625, lbin: 0.125, custom: 1 },
  };
  const PLATES = {
    A: { n: 2, l: "Type A – 2 anchor bolts", t: 0.375 },
    B: { n: 4, l: "Type B – 4 anchor bolts", t: 0.5 },
    C: { n: 4, l: "Type C – 4 bolts, heavy-duty gusseted", t: 0.625 },
  };
  const ANCHORS = {
    w50: { d: 0.5, l: 'Wedge anchor 1/2" × 3-3/4"', emb: '2-1/4"' },
    w63: { d: 0.625, l: 'Wedge anchor 5/8" × 4-1/2"', emb: '2-3/4"' },
    w75: { d: 0.75, l: 'Wedge anchor 3/4" × 5-1/2"', emb: '3-1/4"' },
    s50: { d: 0.5, l: 'Sleeve anchor 1/2" × 3-1/2"', emb: '2-1/4"' },
    e63: { d: 0.625, l: 'Epoxy anchor 5/8" × 6" threaded rod', emb: '4"' },
  };
  const BEAMS = [
    ["box", "Continuous beam (box tube)"],
    ["step", "Step beam (box with a ledge for the deck)"],
    ["cchan", "C beam (structural channel, bolted)"],
  ];
  const BEAM_T = { 3: 0.105, 4: 0.105, 5: 0.1196, 6: 0.1345 };
  const BEAM_CAP144 = { 3: 2800, 4: 4400, 5: 6400, 6: 8600 };
  const CONNECTORS = [
    ["bracket", "Beam end bracket (2 bolt holes)"],
    ["bolted", "C beam bracket (4 bolt holes)"],
  ];
  const SAFETY = [
    ["none", "None"],
    ["drop", "Drop-in safety pin (one in each bolt hole)"],
    ["lock", "Bolt-lock safety pin (one in each bolt hole)"],
    ["hd", "Heavy-duty lock pin + retainer (one in each bolt hole)"],
  ];
  const SAFETY_N = { none: 0, drop: 1, lock: 1, hd: 2 };
  const DECKS = [
    ["none", "None"],
    ["wire", "Wire mesh deck"],
    ["bars", "Safety (pallet-support) bars"],
  ];
  const ORGS = [
    ["none", "None"],
    ["hanging", "Hanging store organizer (fabric bins on rails)"],
  ];
  // ENNAT Rack Protector (product sheet): NR rubber, 19.7 in high, 6,000 lb reference forklift impact, wrap-around
  // band or #12-14 self-drilling screws, black with yellow stripes. One model per upright width.
  const ENNAT_H = 19.7;
  const ENNAT = [
    { id: "PR80", upright: 3, w: 4.1 },
    { id: "PR100", upright: 4, w: 4.9 },
    { id: "PR120", upright: 5, w: 5.8 },
  ];
  const ennatModel = (upright) => (upright <= 3.5 ? ENNAT[0] : upright <= 4.5 ? ENNAT[1] : ENNAT[2]);
  // Published wire mesh deck sizes: panel depth (across the frame) and the widths (along the beam) made for it.
  const DECK_WIDTHS = { 24: [46, 52], 30: [46], 32: [46], 36: [34, 46, 52, 58], 42: [34, 46, 52, 58], 44: [46, 52], 48: [34, 46, 52, 58], 54: [46], 60: [46] };
  const DECK_DEPTHS = Object.keys(DECK_WIDTHS).map(Number);
  const ORG_COLORS = { grey: "#8a9199", blue: "#3f6fb5", green: "#4a9a6a", red: "#c0463d", yellow: "#e0b93a", black: "#2f3338" };
  const GUARDS = [
    ["none", "None"],
    ["ennat", "ENNAT Rack Protector (PR80 / PR100 / PR120)"],
    ["angle", "Angle guard (bolt-on steel U)"],
    ["wrap", "Wrap-around column protector"],
    ["bumper", "Heavy-duty offset bumper guard"],
  ];

  /* =====================================================================
   STATE
   ===================================================================== */
  const DEF = {
    rowType: "single",
    bays: 1,
    flue: 6,
    tie: "none",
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
    slot: "readyrack",
    plate: "B",
    shims: 2,
    anchor: "w50",
    anchorCustom: { d: 0.625, len: 6, emb: 4 },
    beamType: "box",
    beamSize: "auto",
    beamLen: "auto",
    connector: "bracket",
    safety: "drop",
    deck: "wire",
    deckMount: "waterfall",
    deckW: "auto",
    deckVer: 2,
    organizer: "none",
    orgCols: "auto",
    orgRows: "auto",
    orgBinH: 12,
    orgColor: "grey",
    bayType: "middle",
    topExt: 12,
    guard: "none",
    guardH: 18,
    guardWhere: "ends",
  };
  let S = structuredClone(DEF);
  const THEMES = {
    dark: { bg: "#11171d", floor: "#171e24", g1: "#35424c", g2: "#303e48" },
    light: { bg: "#f0f3f5", floor: "#ffffff", g1: "#e2e6e9", g2: "#e9edef" },
  };
  let THEME = "dark";
  try {
    const t = document.documentElement.dataset.theme;
    if (t === "light" || t === "dark") THEME = t;
  } catch (e) {}
  root.dataset.theme = THEME;
  function syncColors() {
    try {
      const ps = getComputedStyle(document.documentElement);
      const get = (n) => (ps.getPropertyValue(n) || "").trim();
      [
        ["--bg", "--frame"],
        ["--panel", "--background"],
        ["--panel2", "--surface-soft"],
        ["--box", "--background"],
        ["--line", "--line"],
        ["--line2", "--border"],
        ["--txt", "--foreground"],
        ["--mut", "--muted-foreground"],
        ["--acc", "--teal"],
        ["--acc2", "--teal-ink"],
        ["--head", "--heading"],
        ["--head2", "--muted-foreground"],
        ["--stage", "--frame"],
        ["--track", "--control"],
        ["--scroll", "--muted-foreground"],
        ["--hover", "--surface-soft"],
        ["--hover2", "--line"],
        ["--line3", "--line"],
      ].forEach(([a, b]) => {
        const v = get(b);
        if (v) root.style.setProperty(a, v);
      });
    } catch (e) {}
  }
  syncColors();
  const V = {
    loads: true,
    dims: true,
    tags: true,
    snap: true,
    measure: false,
    help: "<b>Measure</b> – click the first point. The marker says what is caught.",
  };
  let D = null;
  let BOMROWS = [];
  let CHECKS = [];
  let SUMMARY = { positions: 0, bayLoad: 0, stat: "" };
  let disposed = false;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const prof = () => {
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
  const defOf = (a) => (a.find((x) => x[2]) || a[0])[0];
  const hasOpt = (a, v) => a.some((x) => x[0] === v);

  /** A product whose code was changed in the SKU Wizard stays assigned: the configuration remembers which product each
   *  code stood for. */
  function followRenamed() {
    const refs = S.skuRefs || {};
    const now = (id) => {
      if (!id || SKUS.some((k) => k.id === id) || !refs[id]) return id;
      return SKUS.find((k) => k.ref === refs[id])?.id ?? id;
    };
    if (Array.isArray(S.skuIds)) S.skuIds = S.skuIds.map(now);
    for (const [k, v] of Object.entries(S.levelSkus || {})) S.levelSkus[k] = Array.isArray(v) ? v.map(now) : now(v);
  }
  function rememberRefs() {
    const used = [...S.skuIds, ...Object.values(S.levelSkus).flat()];
    const refs = Object.fromEntries(SKUS.filter((k) => k.ref && used.includes(k.id)).map((k) => [k.id, k.ref]));
    if (Object.keys(refs).length) S.skuRefs = refs;
  }
  /** The SKUs added by hand are saved in the configuration: they join the list again when it is opened. */
  function addSavedSkus() {
    S.customSkus = (Array.isArray(S.customSkus) ? S.customSkus : []).filter((k) => k?.id && k.l > 0 && k.w > 0 && k.h > 0);
    for (const k of S.customSkus) if (!SKUS.some((q) => q.id === k.id)) SKUS.push({ ...k });
  }
  function normalize() {
    addSavedSkus();
    followRenamed();
    S.bays = 1;
    delete S.bayMode;
    S.levels = clamp(Math.round(+S.levels || 1), 1, 10);
    S.pallets = clamp(Math.round(+S.pallets || 2), 1, 4);
    // Any clearance can be typed; 4 in is only the default (the checks warn when it is small).
    S.clr = Number.isFinite(+S.clr) && +S.clr >= 0 && S.clr !== "" ? +S.clr : 4;
    S.vClr = Math.max(4, Math.round(+S.vClr || 4));
    if (S.panel !== "auto") S.panel = Math.max(24, Math.round(+S.panel || 24));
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
    S.topExt = Number.isFinite(+S.topExt) && S.topExt !== "" && +S.topExt >= 0 ? +S.topExt : 12;
    if (S.guard === "inat") S.guard = "ennat"; // the first name of the end-of-row protector
    if (!hasOpt(GUARDS, S.guard)) S.guard = "none";
    // End-of-row protectors only exist on a left or right bay.
    if (S.bayType === "middle") S.guard = "none";
    if (!["ends", "all", "both"].includes(S.guardWhere)) S.guardWhere = "ends";
    if (!["single", "b2b"].includes(S.rowType)) S.rowType = "single";
    if (!["none", "overhead"].includes(S.tie)) S.tie = "none";
    if (!["long", "short"].includes(S.orient)) S.orient = "long";
    if (!hasOpt(BEAMS, S.beamType)) S.beamType = "box";
    if (!hasOpt(CONNECTORS, S.connector)) S.connector = "bracket"; // older saves: pin2, pin3, pin4, hook
    // The beam type decides how it joins the frame: a C beam is bolted with a 4-bolt end plate; the continuous and
    // the step beam have an end plate with pins that go into the teardrop slots of the post (only the plate height
    // changes with the beam height).
    if (S.beamType === "cchan") S.connector = "bolted";
    else if (S.connector === "bolted") S.connector = "bracket";
    if (!hasOpt(SAFETY, S.safety)) S.safety = "drop";
    if (S.anchor !== "custom" && !Object.keys(ANCHORS).includes(S.anchor)) S.anchor = "w50";
    const ac = S.anchorCustom || {};
    S.anchorCustom = {
      d: +ac.d > 0 ? +ac.d : 0.625,
      len: +ac.len > 0 ? +ac.len : 6,
      emb: +ac.emb > 0 ? +ac.emb : 4,
    };
    if (!hasOpt(SLOTS[S.postType], S.slot)) S.slot = SLOTS[S.postType][0][0];
    const g = GAUGES[S.postType];
    // A wall thickness of one's own (inches) is kept as a number; otherwise the gauge is one of the list.
    if (typeof S.gauge === "number" && S.gauge > 0) {
      // custom thickness
    } else if (!g.find((x) => x[0] === S.gauge)) S.gauge = defOf(g);
    const pp = POST_PROFILES[S.postType];
    if (!pp.find((p) => p.id === S.profile))
      S.profile = (pp.find((p) => p.def) || pp.find((p) => !p.custom) || pp[0]).id;
    // Any beam length can be typed (a number or text such as "100"); it is kept as a number.
    if (S.beamLen !== "auto") S.beamLen = Number(S.beamLen) > 0 ? Number(S.beamLen) : "auto";
    if (
      S.beamSize !== "auto" &&
      ![3, 4, 5, 6].includes(+S.beamSize)
    )
      S.beamSize = "auto";
    if (S.frameH !== "auto" && !(Number(S.frameH) > 0)) S.frameH = "auto";
    if (S.frameD !== "auto" && !(Number(S.frameD) > 0)) S.frameD = "auto";
    S.shims = Math.max(0, Math.round(+S.shims || 0));
    S.guardH = Math.max(6, Math.round(+S.guardH || 18));
    if (!["welded", "bolted"].includes(S.braceConn)) S.braceConn = "welded";
    if (!["roll", "struct"].includes(S.postType)) S.postType = "roll";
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
    rememberRefs();
    S.tunnelBays = (S.tunnelBays || []).filter(
      (i, ix, a) =>
        Number.isInteger(+i) && +i >= 0 && +i < S.bays && a.indexOf(i) === ix,
    );
    if (!S.floorLoad) S.tunnelBays = [];
    S.tunnelRemove = S.tunnelRemove === "all" ? "all" : String(clamp(Math.round(+S.tunnelRemove || 1), 1, S.pallets));
  }

  /* =====================================================================
   DERIVED MODEL + BOM + CHECKS
   ===================================================================== */
  function braceLayout(H, g, pat, sel) {
    const y0 = 10,
      y1 = H - 6,
      span = y1 - y0;
    const sp = sel === "auto" ? clamp(g * 1.1, 24, 60) : +sel;
    const np = Math.max(1, Math.round(span / sp)),
      ph = span / np;
    const nodes = [];
    for (let i = 0; i <= np; i++) nodes.push(y0 + i * ph);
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
  function beamCap(size, L) {
    return (BEAM_CAP144[size] * 144) / L;
  }
  function derive() {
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
    const p = prof(),
      sx = p.w,
      sz = p.d,
      n = S.pallets,
      c = +S.clr;
    // Beam length is the clear opening between posts: n pallets + (n + 1) clearances.
    const reqLen = n * pwMax + (n + 1) * c;
    const autoLen = Math.round(reqLen * 10) / 10;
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
    const autoD = STD_D.find((v) => v >= pdMax - 2) || Math.ceil(pdMax);
    // A pallet must rest on both beams: the distance between the beams (frame depth minus the posts) can never be
    // greater than the depth of the shallowest pallet. A deeper frame is not allowed: it is brought back to the limit.
    const palletDepthMin = Math.min(...skus.map((k) => k.palB ?? k.pd));
    const maxDp = Math.max(2 * sz + 4, palletDepthMin + sz - 1);
    const DpRequested = S.frameD === "auto" ? autoD : +S.frameD;
    const Dp = Math.min(DpRequested, maxDp);
    const frameDAdjusted = DpRequested > maxDp + 1e-6;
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
    const B = S.levels,
      openAuto = hMax + +S.vClr;
    const lv = [];
    let s2 = 0;
    for (let i = 0; i <= B; i++) {
      const levelOpenAuto =
        Math.max(...(levelSkus[i] || []).map((k) => k.h), hMax) + +S.vClr;
      const open = S.levelOpen[i] > 0 ? +S.levelOpen[i] : levelOpenAuto;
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
        const lift = L.deck === "wire" ? 0.1 : L.deck === "bars" ? 1.0 : 0;
        L.base = L.top + lift;
      }
      if (i < B) {
        L.nextUnder = s2 + open;
        L.nextTop = L.nextUnder + beamH;
        s2 = L.nextTop;
      }
      lv.push(L);
    }
    // Frame height by bay type: a middle bay's frames end topExt above the top beam (12 in by default);
    // the row-end frame of a left or right bay goes up to the top of the product.
    const fit = (r) => STD_H.find((v) => v >= r - 1e-6) || Math.ceil(r / 12) * 12;
    const topProduct = Math.max(...(levelSkus[B] || []).map((k) => k.h), 0);
    const reqMid = s2 + +S.topExt;
    const reqEnd = s2 + (S.levelOpen[B] > 0 ? lv[B].open : topProduct);
    const endBay = S.bayType === "left" || S.bayType === "right";
    const reqH = endBay ? Math.max(reqMid, reqEnd) : reqMid;
    const autoH = fit(reqH);
    // A frame always holds its top beam: a lower height is raised, as a beam length too short is.
    const holds = fit(s2 + 3);
    const frameHAdjusted = S.frameH !== "auto" && +S.frameH < s2 + 3 - 1e-6;
    const H = S.frameH === "auto" ? autoH : frameHAdjusted ? holds : +S.frameH;
    const Hmid = S.frameH === "auto" ? fit(reqMid) : H;
    const Hend = S.frameH === "auto" ? fit(reqEnd) : H;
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
      openAuto,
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
  function plateDims() {
    const t = D.plate;
    const sx = D.sx,
      sz = D.sz;
    return S.plate === "A"
      ? { x: sx + 2, z: sz + 6, t: t.t, n: 2 }
      : S.plate === "B"
        ? { x: sx + 4.5, z: sz + 4.5, t: t.t, n: 4 }
        : { x: sx + 6, z: sz + 6, t: t.t, n: 4 };
  }
  function posPerLevel(i) {
    if (i === 0) {
      if (!S.floorLoad || D.lv[0].org) return 0;
      return S.bays * D.n - D.tunnels.length * D.rem;
    }
    return S.bays * D.n;
  }
  function buildBOM() {
    const rows = [],
      add = (sec, item, qty, spec) => {
        if (qty > 0) rows.push({ sec, item, qty, spec });
      };
    const R = D.rows,
      bays = S.bays,
      F = D.frames,
      posts = F * 2,
      H = D.H;
    const gl = GAUGES[S.postType].find((g) => g[0] === S.gauge) || [String(S.gauge), Number(S.gauge)];
    const postTxt = `${S.postType === "roll" ? "Roll-form" : "Structural"} ${D.sx}"×${D.sz}" · ${S.postType === "roll" && typeof S.gauge !== "number" ? gl[0] + " ga" : gl[0] + '" wall'} · ${SLOTS[S.postType].find((s) => s[0] === S.slot)[1]}`;
    const bl = D.bl,
      hN = bl.hs.length * F,
      dN = bl.ds.length * F;
    const diagL = Math.hypot(D.gap, bl.ph);
    add(
      "Upright frames",
      `Upright frame assemblies (${S.braceConn === "welded" ? "welded" : "bolted"})`,
      F,
      `${H}" H × ${D.Dp}" D · ${BRACE_PAT.find((b) => b[0] === S.brace)[1]}`,
    );
    add("Upright frames", "Posts", posts, `${H}" long · ${postTxt}`);
    add(
      "Upright frames",
      "Horizontal braces",
      hN,
      `${D.gap.toFixed(1)}" · ${D.bsec.l}`,
    );
    add(
      "Upright frames",
      "Diagonal braces",
      dN,
      `${diagL.toFixed(1)}" · ${D.bsec.l}`,
    );
    if (S.braceConn === "bolted")
      add(
        "Upright frames",
        "Brace bolts + nuts",
        (hN + dN) * 2,
        '3/8" Gr.5 × 1" hex bolt, nut & washer (1 per brace end)',
      );
    else
      add(
        "Upright frames",
        "Shop weld joints",
        (hN + dN) * 2,
        "Brace-to-post welds (2 per brace)",
      );
    const pd = plateDims();
    add(
      "Base plates & anchoring",
      `Base plates – ${D.plate.l}`,
      posts,
      `${pd.x}" × ${pd.z}" × ${pd.t}" plate`,
    );
    add(
      "Base plates & anchoring",
      "Anchor bolts",
      posts * pd.n,
      `${D.anchor.l} · embed ${D.anchor.emb} (default)`,
    );
    add(
      "Base plates & anchoring",
      "Shims",
      posts * S.shims,
      '1/16" steel shim (per base plate: ' + S.shims + ")",
    );
    const beams = bays * D.B * 2 * R;
    const bsz = `${D.beamSize}" ${BEAMS.find((b) => b[0] === D.bType)[1]}`;
    add(
      "Beams & connectors",
      `Beams`,
      beams,
      `${bsz} × ${D.beamLen}" (c/c of posts)`,
    );
    const conn = CONNECTORS.find((c) => c[0] === S.connector)[1];
    add(
      "Beams & connectors",
      "Beam end connectors",
      beams * 2,
      `${conn} (welded to beam)`,
    );
    // The holes of the bracket (4 for a C beam, 2 for the others) take the fastener that the safety pin choice names.
    const holes = S.beamType === "cchan" ? 4 : 2;
    add(
      "Beams & connectors",
      "Bracket fasteners",
      beams * 2 * holes,
      S.safety === "none"
        ? `${holes} holes per bracket, left open`
        : `${SAFETY.find((x) => x[0] === S.safety)[1]} – ${holes} per bracket`,
    );

    let wire = 0,
      bars = 0,
      orgK = 0;
    const np = D.deckN;
    for (let i = 1; i <= D.B; i++) {
      const l = D.lv[i];
      if (l.deck === "wire") wire += bays * R * np;
      if (l.deck === "bars") bars += bays * R * D.n * 2;
    }
    add(
      "Decking & accessories",
      "Wire mesh deck panels",
      wire,
      `${D.deckDepth}" D × ${D.deckW}" W (${np} per bay-level), ${S.deckMount === "inside" ? "drop-in (lip inside the beam)" : "waterfall (lip over the outside of the beam)"} · galvanized`,
    );
    add(
      "Decking & accessories",
      "Safety (pallet-support) bars",
      bars,
      `${D.Dp - D.sz + 2}" long (2 per pallet position)`,
    );
    if (D.lv[0].org) orgK += bays * R; // hangs from the first beam, on the floor level
    add(
      "Decking & accessories",
      ORGS.find((o) => o[0] === S.organizer)[1],
      orgK,
      `1 per bay-level · ${S.orgCols === "auto" ? "auto" : S.orgCols} columns × ${D.lv[0].org ? organizerRows() : 0} rows of ${S.orgBinH}" bins, ${S.orgColor} fabric, on rails and trolleys`,
    );
    if (D.b2b) {
      const per = H <= 192 ? 2 : H <= 288 ? 3 : 4;
      add(
        "Row & aisle accessories",
        "Row spacers (back-to-back)",
        (bays + 1) * per,
        `${D.flue}" flue · ${per} per frame position`,
      );
    }
    if (S.tie !== "none") {
      add(
        "Row & aisle accessories",
        "Cross-aisle overhead ties",
        bays + 1,
        `${S.aisle}" aisle · 1 per frame position`,
      );
      add(
        "Row & aisle accessories",
        "Tie bolts + nuts",
        (bays + 1) * 4,
        '1/2" Gr.5',
      );
    }
    if (S.guard !== "none") {
      const fr = 1,
        pp = S.guardWhere === "both" ? 2 : 1;
      add(
        "Post protection",
        S.guard === "ennat" ? `ENNAT Rack Protector ${D.guardModel.id}` : GUARDS.find((g) => g[0] === S.guard)[1],
        fr * pp * R,
        S.guard === "ennat"
          ? `${ENNAT_H}" high, ${D.guardModel.w}" wide, for ${D.guardModel.upright}" uprights, 6,000 lb reference impact; wrap-around band or #12-14 self-drilling screws`
          : `${S.guardH}" high`,
      );
    }
    const tPost = gl[1],
      perim = 2 * (D.sx + D.sz);
    let w = posts * H * perim * tPost * 0.2836;
    w += (hN * D.gap + dN * diagL) * D.bsec.lbin;
    w +=
      beams * (D.beamLen * 2 * (D.beamH + 2) * BEAM_T[D.beamSize] * 0.2836 + 4);
    w += posts * pd.x * pd.z * pd.t * 0.2836;
    w += wire * 2.3 * (D.clearOpen / np / 12) * ((D.Dp - D.sz) / 12);
    D.steel = w;
    BOMROWS = rows;
  }
  const fmt = (v) => Math.round(v).toLocaleString("en-US");
  function ftin(v) {
    const f = Math.floor(v / 12),
      i = v - f * 12;
    return `${f}' ${i.toFixed(1)}"`;
  }
  /** The rows of bins of the store organizer that really hang under the first beam. */
  function organizerRows() {
    const fit = Math.max(1, Math.floor((D.lv[0].open - 8) / S.orgBinH));
    return S.orgRows === "auto" ? Math.min(6, fit) : Math.min(+S.orgRows, fit);
  }
  function buildChecks() {
    const c = [],
      add = (s, t) => c.push({ s, t });
    if (S.anchor === "custom" && S.anchorCustom.emb > S.anchorCustom.len)
      add("bad", `Anchor embedment ${S.anchorCustom.emb}" is longer than the anchor (${S.anchorCustom.len}").`);
    if (D.frameHAdjusted)
      add("bad", `Frame height ${S.frameH}" cannot hold the top beam (${D.lv[D.B].top.toFixed(1)}"): raised to ${D.H}".`);
    // A load taller than its opening goes through the beam above.
    for (let i = S.floorLoad ? 0 : 1; i < D.B; i++) {
      if (D.lv[i].org) continue;
      const load = Math.max(...D.skusAt(i).map((k) => k.h));
      if (D.lv[i].open < load - 1e-6)
        add("bad", `${i ? "Level " + i : "Floor"}: the ${D.lv[i].open.toFixed(1)}" opening is lower than its ${load}" load – it would hit the beam above.`);
    }
    if (D.lv[0].org && S.orgRows !== "auto" && +S.orgRows > organizerRows())
      add("warn", `Only ${organizerRows()} row(s) of ${S.orgBinH}" bins fit under the first beam (${S.orgRows} asked).`);
    if (D.beamAdjusted)
      add(
        "bad",
        `Pallets do not fit: ${D.n} pallet(s) of ${D.pwMax}" with ${D.c}" clearance need a ${D.reqLen.toFixed(1)}" beam; ${D.beamLenRaw.toFixed(1)}" is too short (calculated with ${D.beamLen.toFixed(1)}").`,
      );
    if (D.H < D.reqH - 0.01)
      add(
        "bad",
        `Frame height ${D.H}" is less than the ${D.reqH.toFixed(1)}" required for the selected levels / openings.`,
      );
    else
      add(
        "ok",
        `Frame height ${D.H}" covers all levels (required ${D.reqH.toFixed(1)}").`,
      );
    const hd = D.H / D.Dp;
    add(
      hd > 8 ? "bad" : hd > 6 ? "warn" : "ok",
      `Height : depth = ${hd.toFixed(1)} : 1${hd > 6 ? " – above the 6:1 guideline; anchoring / engineering review needed." : "."}`,
    );
    const cap = beamCap(D.beamSize, D.beamLen);
    add(
      D.beamLoad > cap ? "bad" : D.beamLoad > cap * 0.85 ? "warn" : "ok",
      `Beam pair load ${fmt(D.beamLoad)} lb vs indicative capacity ${fmt(cap)} lb (${D.beamSize}" @ ${D.beamLen}"). Indicative only.`,
    );
    if (!D.deckPublished && D.lv.some((l) => l.deck === "wire"))
      add("warn", `Wire mesh deck ${D.deckDepth}" × ${D.deckW}" is not a published size (${DECK_WIDTHS[D.deckDepth].join(", ")}" widths exist for ${D.deckDepth}" deep).`);
    if (S.guard === "ennat" && D.sx > 5.2)
      add("warn", `No ENNAT Rack Protector for a ${D.sx}" wide upright (PR80, PR100 and PR120 fit 3, 4 and 5 in uprights).`);
    if (D.frameDAdjusted)
      add(
        "bad",
        `Frame depth ${D.DpRequested}" is too deep for a ${D.palletDepthMin}" pallet: it would fall between the beams. The frame is limited to ${D.maxDp}" so that the pallet rests on both beams.`,
      );
    const span = D.Dp - D.sz + D.beamW;
    if (D.pdMax < D.Dp - D.sz + 1)
      add(
        "bad",
        `Pallet depth ${D.pdMax}" does not bridge the beams (${(D.Dp - D.sz).toFixed(1)}" c/c) – use a shallower frame or add decking.`,
      );
    else if (D.pdMax > span + 6)
      add(
        "warn",
        `Pallet overhang ${((D.pdMax - span) / 2).toFixed(1)}" each side – exceeds 3" typical limit.`,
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
    if (D.pdMax > D.Dp)
      add(
        "bad",
        `Pallet depth ${D.pdMax}" is greater than the ${D.Dp}" frame depth.`,
      );
    else if (D.Dp - D.pdMax > 6)
      add(
        "bad",
        `Frame depth ${D.Dp}" does not match the ${D.pdMax}" pallet depth (${(D.Dp - D.pdMax).toFixed(0)}" too deep): the pallet would not sit on both beams.`,
      );
    if (
      S.postType === "struct" &&
      S.connector === "bracket" &&
      S.slot !== "teardrop"
    )
      add("warn", "The bracket is made for teardrop-punched posts.");
    if (S.postType === "roll" && S.connector === "bolted")
      add(
        "warn",
        "Bolted end-plate connectors are normally used with structural / punched posts.",
      );
    if (D.tunnels.length) {
      const h = D.lv[1].under;
      add(
        h < 96 ? "warn" : "ok",
        `Tunnel opening: ${D.clearOpen.toFixed(1)}" W × ${h.toFixed(1)}" H (bays ${D.tunnels.map((i) => i + 1).join(", ")}).`,
      );
    }
    if (S.tie !== "none")
      add(
        "ok",
        `Overhead ties across ${S.aisle}" aisle at frame tops (opposite row shown as ghost, not in BOM).`,
      );
    for (let i = 1; i <= D.B; i++) {
      if (D.lv[i].top > D.H - 3) {
        add(
          "bad",
          `Beam level ${i} (top ${D.lv[i].top.toFixed(1)}") exceeds frame height.`,
        );
        break;
      }
    }
    return c;
  }
  function computeSummary() {
    const positions =
      [...Array(D.B + 1).keys()].reduce((a, i) => a + posPerLevel(i), 0) *
      D.rows;
    const bayLoad = [...Array(D.B + 1).keys()].reduce(
      (a, i) => a + posPerLevel(i) * (D.skusAt(i)?.[0]?.wt ?? D.wtMax),
      0,
    );
    return {
      positions,
      bayLoad,
      stat: `${D.length.toFixed(0)}" L × ${D.width.toFixed(0)}" D × ${D.H}" H`,
    };
  }

  /* =====================================================================
   DESCRIPTORS (resolved schema consumed by React)
   ===================================================================== */
  const nums = (a, u) => a.map((v) => [v, v + (u || "")]);
  const GROUPS = [
    {
      g: "Row layout",
      f: [
        {
          k: "rowType",
          t: "seg",
          l: "Row configuration",
          o: [
            ["single", "Single row"],
            ["b2b", "Back-to-back"],
          ],
        },
        {
          k: "flue",
          t: "select",
          l: "Flue space between rows",
          o: nums([4, 6, 8, 10, 12], " in"),
          show: () => S.rowType === "b2b",
        },
        {
          k: "tie",
          t: "select",
          l: "Cross-aisle tie",
          o: [
            ["none", "No cross-aisle tie"],
            ["overhead", "Overhead tie to opposite row"],
          ],
        },
        {
          k: "aisle",
          t: "select",
          l: "Aisle width (tie span)",
          o: nums([72, 96, 108, 120, 132, 144, 168], " in"),
          show: () => S.tie !== "none",
        },
      ],
    },
    {
      g: "Load & SKUs",
      f: [
        { t: "skus", l: "SKUs" },
        {
          k: "pallets",
          t: "seg",
          l: "Pallet positions per bay level",
          o: [
            [1, "1"],
            [2, "2"],
            [3, "3"],
            [4, "4"],
          ],
        },
        {
          k: "orient",
          t: "select",
          l: "Pallet orientation",
          o: [
            ["short", "Short side facing the aisle (standard in Canada)"],
            ["long", "Long side facing the aisle"],
          ],
        },
        {
          k: "clr",
          t: "select",
          l: "Clearance between pallets / posts",
          o: nums([3, 4, 5, 6], " in"),
          h: () =>
            `Post-to-pallet ${D.slotEnd.toFixed(1)}" · pallet-to-pallet ${D.slotGap.toFixed(1)}" · beam width ${D.beamLen.toFixed(0)}".`,
        },
      ],
    },
    {
      g: "Levels, openings & tunnels",
      f: [
        {
          k: "floorLoad",
          t: "seg",
          l: "Pallet positions on floor (level 0)",
          o: [
            [true, "Yes"],
            [false, "No"],
          ],
        },
        {
          k: "levels",
          t: "range",
          l: "Beam levels (above floor)",
          min: 1,
          max: 10,
          u: "levels",
          h: () =>
            `Top beam at ${D.lv[D.B].top.toFixed(1)}" · frame needs ≥ ${D.reqH.toFixed(1)}".`,
        },
        {
          k: "vClr",
          t: "select",
          l: "Clearance above load (auto openings)",
          o: nums([4, 5, 6, 8, 10, 12], " in"),
          h: () =>
            `Auto opening = highest product (${D.hMax}") + ${S.vClr}" clearance = ${D.openAuto}", the same on every level.`,
        },
        {
          t: "levels",
          l: "Levels",
          h: "Clear opening = height from the level surface to the underside of the next beam (minimum 12 in).",
        },
        { t: "tunnels", l: "Tunnel (remove floor pallet positions)" },
      ],
    },
    {
      g: "Upright frame",
      f: [
        {
          k: "bayType",
          t: "select",
          l: "Bay type",
          o: [
            ["middle", "Middle bay"],
            ["left", "Left end bay"],
            ["right", "Right end bay"],
          ],
          h: () =>
            S.bayType === "middle"
              ? `Frames end ${S.topExt} in above the top beam.`
              : `Row-end frame goes up to the top of the product (${D.topProduct} in); end-of-row protectors are available.`,
        },
        {
          k: "topExt",
          t: "select",
          l: "Frame above the top beam",
          o: nums([6, 12, 18, 24], " in"),
        },
        {
          k: "frameH",
          t: "select",
          l: "Frame height",
          o: () => [
            ["auto", `Auto-fit (${D.autoH} in)`],
            ...STD_H.map((v) => [v, v + " in"]),
          ],
          h: () =>
            D.H < D.reqH - 0.01
              ? `⚠ Below required ${D.reqH.toFixed(1)}".`
              : `Required ≥ ${D.reqH.toFixed(1)}".`,
        },
        {
          k: "frameD",
          t: "select",
          l: "Frame depth",
          o: () => [
            ["auto", `Auto (${D.autoD} in)`],
            ...STD_D.map((v) => [v, v + " in"]),
          ],
          h: () =>
            `At most ${D.maxDp.toFixed(0)} in for the shallowest pallet (${D.palletDepthMin} in): it must rest on both beams.`,
        },
        {
          k: "brace",
          t: "select",
          l: "Horizontal / diagonal brace pattern",
          o: BRACE_PAT,
          h: () =>
            `${D.bl.hs.length} horizontals + ${D.bl.ds.length} diagonals per frame · ${D.bl.np} panels @ ${D.bl.ph.toFixed(1)}".`,
        },
        {
          k: "panel",
          t: "select",
          l: "Brace panel spacing",
          o: [["auto", "Auto"], ...nums([24, 30, 36, 42, 48, 60], " in")],
        },
        {
          k: "braceSec",
          t: "select",
          l: "Brace section",
          o: Object.entries(BRACE_SEC).map(([k, v]) => [
            k,
            k === "custom" ? "Custom…" : v.l,
          ]),
        },
        {
          t: "custom",
          l: "Custom brace section (w × h × wall)",
          customKey: "braceSecCustom",
          h: "Inches: web width × flange height × wall thickness.",
          show: () => S.braceSec === "custom",
        },
        {
          k: "braceConn",
          t: "seg",
          l: "Brace connection",
          o: [
            ["welded", "Welded"],
            ["bolted", "Bolted"],
          ],
        },
      ],
    },
    {
      g: "Posts",
      f: [
        {
          k: "postType",
          t: "select",
          l: "Post type",
          o: [
            ["roll", "Roll form"],
            ["struct", "Structural"],
          ],
        },
        {
          k: "profile",
          t: "select",
          l: "Post profile (width × depth)",
          o: () =>
            POST_PROFILES[S.postType].map((p) => [
              p.id,
              p.custom
                ? "Custom…"
                : `${p.w} in × ${p.d} in`,
            ]),
          h: () => "Width along beam direction × depth across the frame.",
        },
        {
          t: "custom",
          l: "Custom post profile (w × d)",
          customKey: "profileCustom",
          h: "Inches: width along the beam × depth across the frame.",
          show: () => S.profile === "custom",
        },
        {
          k: "gauge",
          t: "select",
          l: () =>
            S.postType === "roll" ? "Post gauge" : "Post wall thickness",
          o: () =>
            GAUGES[S.postType].map((g) => [
              g[0],
              S.postType === "roll"
                ? `${g[0]} gauge (${g[1]}")`
                : `${g[1]}" wall`,
            ]),
          u: "in",
          seed: 0.09,
          h: "Custom: the wall thickness in inches.",
        },
        {
          k: "slot",
          t: "select",
          l: "Post slot / hole type",
          o: () => SLOTS[S.postType],
        },
      ],
    },
    {
      g: "Base plate & anchors",
      f: [
        {
          k: "plate",
          t: "select",
          l: "Base plate type",
          o: Object.entries(PLATES).map(([k, v]) => [k, v.l]),
        },
        {
          k: "shims",
          t: "select",
          l: "Shims per base plate",
          o: nums([0, 1, 2, 3, 4, 5, 6, 8, 10]),
          u: "shims",
        },
        {
          k: "anchor",
          t: "select",
          l: "Anchor (default suggestion)",
          o: [...Object.entries(ANCHORS).map(([k, v]) => [k, v.l]), ["custom", "Custom…"]],
          h: () =>
            `Min. embedment ${D.anchor.emb} · ${D.plate.n} anchors per plate · ${D.frames * 2 * D.plate.n} total.`,
        },
        {
          t: "custom",
          l: "Custom anchor (diameter × length × embedment)",
          customKey: "anchorCustom",
          h: "Inches. The embedment is the depth the anchor goes into the slab.",
          show: () => S.anchor === "custom",
        },
      ],
    },
    {
      g: "Beams & connectors",
      f: [
        { k: "beamType", t: "select", l: "Beam type", o: BEAMS },
        {
          k: "beamSize",
          t: "select",
          listOnly: true, // the capacities are known for these heights only
          l: "Beam face height",
          o: () => [
            ["auto", `Auto – size for load (${D.beamSize} in)`],
            ...[3, 4, 5, 6].map((v) => [v, v + " in"]),
          ],
          h: () =>
            `Pair load ${fmt(D.beamLoad)} lb · indicative capacity ${fmt(beamCap(D.beamSize, D.beamLen))} lb.`,
        },
        {
          k: "beamLen",
          t: "select",
          l: "Beam length (c/c of posts)",
          o: () => [
            ["auto", `Auto (${D.autoLen} in)`],
            ...STD_L.map((v) => [v, v + " in"]),
          ],
          h: () =>
            `Required ≥ ${D.reqLen.toFixed(1)}"; shorter manual lengths are increased automatically.`,
        },
        {
          k: "connector",
          t: "select",
          l: "Beam connector type",
          o: () => (S.beamType === "cchan" ? CONNECTORS.filter((c) => c[0] === "bolted") : CONNECTORS.filter((c) => c[0] !== "bolted")),
          h: () =>
            S.beamType === "cchan"
              ? "C beam bracket: twice the height of the beam, 4 bolt holes. What goes in the holes depends on the safety pin."
              : `Bracket the height of the beam (${D.beamH} in), 2 bolt holes. What goes in the holes depends on the safety pin. (The C beam bracket is twice the beam height with 4 holes.)`,
        },
        { k: "safety", t: "select", l: "Safety pin", o: SAFETY },
      ],
    },
    {
      g: "Decking & accessories",
      f: [
        {
          k: "deckMount",
          t: "select",
          l: "Wire deck mounting",
          o: [
            ["waterfall", "Waterfall – lip over the outside of the beam"],
            ["inside", "Drop-in – lip inside the beam"],
          ],
        },
        {
          k: "deckW",
          t: "select",
          l: "Wire panel width",
          o: () => [["auto", `Auto (${D.deckW} in)`], ...nums([34, 46, 52, 58], " in")],
          u: "in",
          h: () => `Panels ${D.deckDepth}" deep × ${D.deckW}" wide, ${D.deckN} per bay level${D.deckPublished ? "" : " – not a published size"}.`,
        },
        {
          k: "organizer",
          t: "select",
          l: "Store organizer",
          o: ORGS,
          h: "Applies to the first beam level only",
        },
        {
          k: "orgCols",
          t: "select",
          l: "Organizer columns per bay",
          o: [["auto", "Auto (about one per 12 in)"], ...nums([4, 6, 8, 10, 12, 14, 16], "")],
          u: "columns",
          show: () => S.organizer !== "none",
        },
        {
          k: "orgRows",
          t: "select",
          l: "Organizer rows of bins",
          o: [["auto", "Auto (as many as fit)"], ...nums([2, 3, 4, 5, 6], "")],
          u: "rows",
          h: () => `Up to ${Math.max(1, Math.floor((D.lv[0].open - 8) / S.orgBinH))} rows fit under the first beam.`,
          show: () => S.organizer !== "none",
        },
        {
          k: "orgBinH",
          t: "select",
          l: "Organizer bin height",
          o: nums([8, 10, 12, 14, 16, 18], " in"),
          show: () => S.organizer !== "none",
        },
        {
          k: "orgColor",
          t: "select",
          l: "Organizer fabric colour",
          o: Object.keys(ORG_COLORS).map((c) => [c, c[0].toUpperCase() + c.slice(1)]),
          show: () => S.organizer !== "none",
        },
      ],
    },
    {
      g: "Post protection",
      f: [
        {
          k: "guard",
          t: "select",
          l: "End-of-row post guard (left or right bay only)",
          o: GUARDS,
          show: () => S.bayType !== "middle",
          h: () =>
            S.guard === "ennat"
              ? `${D.guardModel.id} for a ${D.guardModel.upright} in upright: ${ENNAT_H} in high, ${D.guardModel.w} in wide, 6,000 lb reference impact.`
              : "",
        },
        {
          k: "guardH",
          t: "select",
          l: "Guard height",
          o: nums([12, 18, 24, 36, 42], " in"),
          show: () => S.guard !== "none" && S.guard !== "ennat",
        },
        {
          k: "guardWhere",
          t: "select",
          l: "Guard placement",
          o: [
            ["ends", "Row-end frame, aisle-side post"],
            ["both", "Row-end frame, both posts"],
          ],
          show: () => S.guard !== "none",
        },
      ],
    },
  ];
  const optsOf = (f) => (typeof f.o === "function" ? f.o() : f.o);
  const labelOf = (f) => (typeof f.l === "function" ? f.l() : f.l);
  function describeFields(): GroupDescriptor[] {
    return GROUPS.map((grp) => ({
      title: grp.g,
      fields: grp.f.map((f) => {
        const value = f.t === "custom" ? S[f.customKey] : f.k ? S[f.k] : undefined;
        return {
          key: f.k,
          type: f.t,
          label: labelOf(f) || "",
          options: f.o ? optsOf(f) : undefined,
          value,
          min: f.min,
          max: f.max,
          unit: f.u,
          customSeed: f.seed,
          hint: typeof f.h === "function" ? f.h() : f.h,
          visible: f.show ? !!f.show() : true,
          customKey: f.customKey,
          listOnly: f.listOnly,
          disabled:
            typeof f.disabled === "function" ? !!f.disabled() : !!f.disabled,
        };
      }),
    }));
  }
  function derivedModel() {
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
      bracket: { holes: D.bType === "cchan" ? 4 : 2, height: D.bType === "cchan" ? D.beamH * 2 : D.beamH, over: D.bType === "cchan" ? 0.25 : 0 },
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

  /* =====================================================================
   SNAPSHOT / SUBSCRIPTIONS
   ===================================================================== */
  const listeners = [];
  function measureList() {
    return meas.map((m, i) => {
      const d = m.b.clone().sub(m.a);
      const delta = `ΔX ${Math.abs(d.x).toFixed(1)} · ΔY ${Math.abs(d.y).toFixed(1)} · ΔZ ${Math.abs(d.z).toFixed(1)}`;
      return {
        i,
        text: m.text || `<b>${m.a.distanceTo(m.b).toFixed(2)}"</b> &nbsp;${delta}`,
        delta,
      };
    });
  }
  function snapshot(): ConfiguratorSnapshot {
    return {
      config: structuredClone(S),
      skus: SKUS.map((k) => ({ ...k })),
      derived: derivedModel(),
      bom: BOMROWS.map((r) => ({ ...r })),
      checks: CHECKS.map((c) => ({ ...c })),
      groups: describeFields(),
      summary: { ...SUMMARY },
      measure: {
        active: V.measure,
        snap: V.snap,
        help: V.help,
        list: measureList(),
      },
      visibility: { loads: V.loads, dims: V.dims, tags: V.tags },
      selection: selectionInfo(),
      history: { undo: past.length > 0, redo: future.length > 0 },
    };
  }
  function notify() {
    if (disposed) return;
    const s = snapshot();
    listeners.slice().forEach((f) => f(s));
  }

  /* =====================================================================
   3D
   ===================================================================== */
  const vp = root.querySelector("#viewport");
  const ovRoot = root.querySelector("#overlay");
  if (!vp || !ovRoot)
    throw new Error("Configurator engine requires #viewport and #overlay inside root");
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  vp.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(THEMES[THEME].bg);
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 20000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.maxPolarAngle = Math.PI / 2 - 0.005;
  scene.add(new THREE.HemisphereLight("#ffffff", "#44505c", 1.0));
  const sun = new THREE.DirectionalLight("#ffffff", 1.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);
  const env = new THREE.Group(),
    content = new THREE.Group(),
    measG = new THREE.Group();
  scene.add(env, content, measG);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshStandardMaterial({
      color: THEMES[THEME].floor,
      roughness: 0.95,
      metalness: 0,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.userData.floor = true;
  env.add(floor);
  let grid = null;

  const mat = (c, o = {}) =>
    new THREE.MeshStandardMaterial({
      color: c,
      roughness: 0.55,
      metalness: 0.35,
      ...o,
    });
  const COL = {
    post: PALETTE.frame,
    brace: PALETTE.brace,
    beam: PALETTE.beam,
    conn: PALETTE.beamEdge,
    plate: "#8d97a3",
    shim: "#e0bb5c",
    anchor: "#cfd5dc",
    pallet: "#b98c52",
    guard: "#f5c60d",
    guardDark: "#2b2e33",
    hw: "#b8c0c8",
    org: "#4db8ad",
    pin: "#e2352c",
    spacer: "#8a95a1",
    tie: "#6b7784",
    tunnel: "#4db8ad",
    deck: "#cdd5dd",
  };
  const MS = {},
    MG = {};
  for (const k in COL) {
    MS[k] = mat(COL[k]);
    MG[k] = mat(COL[k], { transparent: true, opacity: 0.2, depthWrite: false });
  }
  MS.pallet.roughness = 0.9;
  MS.pallet.metalness = 0;
  MS.palletBlue = mat("#1c6fe0", { roughness: 0.55, metalness: 0.02 });
  MS.palletPlastic = mat(PALETTE.palletPlastic, { roughness: 0.4, metalness: 0.02 });
  MS.palletWood = mat("#dcb87a", { roughness: 0.95, metalness: 0 });
  MS.palletBlueDark = mat("#084c9e", { roughness: 0.6, metalness: 0.05 });
  MS.orgFabric = mat("#8a9199", { roughness: 0.95, metalness: 0 });
  MS.orgLabel = mat("#d7dde3", { roughness: 0.9, metalness: 0 });
  MS.orgRail = mat("#c5ccd3", { roughness: 0.35, metalness: 0.7 });
  const loadMats = ["#c9a26b", "#9db8cc", "#cc9494", "#a8cc9a", "#dcc57b"].map(
    (c) => mat(c, { roughness: 0.9, metalness: 0 }),
  );
  const cartonTex = packagingTexture("carton");
  // Per-SKU tint multiplied onto the packaging texture so different products
  // are visually distinguishable in the render.
  const loadTints = ["#ffffff", "#a9cbe8", "#e8a9a9", "#b4e0a0", "#f2dc7a"];
  loadMats.forEach((m, i) => {
    m.map = cartonTex;
    m.color.set(loadTints[i % loadTints.length]);
    m.needsUpdate = true;
  });
  MS.palletWood.map = packagingTexture("wood");
  MS.palletWood.color.set("#fff0d2");
  MS.palletWood.needsUpdate = true;
  const bagTex = packagingTexture("bag");
  const loadMatsBag = loadMats.map((m, i) => {
    const next = m.clone();
    next.map = bagTex;
    next.color.set(loadTints[i % loadTints.length]);
    next.needsUpdate = true;
    return next;
  });
  // The units of a load: the same shapes and textures as the SKU Wizard (pallet-geometry.ts, packaging-textures.ts).
  const UNIT_KITS = {};
  function unitKit(kind, sku) {
    const key = kind + sku;
    if (UNIT_KITS[key]) return UNIT_KITS[key];
    const tint = loadTints[sku % loadTints.length];
    const std = (map, color = tint) => new THREE.MeshStandardMaterial({ map, color, roughness: 0.9 });
    let kit;
    if (kind === "tote")
      kit = { geometry: createToteGeometry(), material: new THREE.MeshStandardMaterial({ color: "#597f87", roughness: 0.55 }) };
    else if (kind === "bag") kit = { geometry: createBagGeometry(), material: std(packagingTexture("bag")) };
    else {
      const side = std(cartonTex),
        top = std(packagingTexture("top"));
      kit = { geometry: new THREE.BoxGeometry(1, 1, 1), material: [side, side, top, side, side, side] };
    }
    return (UNIT_KITS[key] = kit);
  }
  function tex(draw, w = 64, h = 64) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const SLOTTEX = {};
  function slotMat(type) {
    if (SLOTTEX[type]) return SLOTTEX[type];
    const t = tex((g, w, h) => {
      g.fillStyle = "#07162f";
      const rr = (x, y, ww, hh, r) => {
        g.beginPath();
        g.roundRect(x, y, ww, hh, r);
        g.fill();
      };
      if (type === "teardrop") {
        g.beginPath();
        g.arc(32, 18, 9, 0, 7);
        g.fill();
        rr(27, 22, 10, 22, 4);
      } else if (type === "keyhole") {
        g.beginPath();
        g.arc(32, 16, 8, 0, 7);
        g.fill();
        rr(29, 20, 6, 32, 3);
      } else if (type === "readyrack") {
        rr(22, 14, 20, 34, 10);
      } else if (type === "double") {
        rr(17, 12, 10, 38, 4);
        rr(37, 12, 10, 38, 4);
      } else {
        g.beginPath();
        g.arc(32, 32, 8, 0, 7);
        g.fill();
      }
    });
    return (SLOTTEX[type] = new THREE.MeshStandardMaterial({
      map: t,
      transparent: true,
      alphaTest: 0.08,
      roughness: 0.8,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }));
  }
  const meshTex = tex(
    (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = "#e5ebf1";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, 1.5);
      g.lineTo(w, 1.5);
      g.moveTo(1.5, 0);
      g.lineTo(1.5, h);
      g.stroke();
    },
    32,
    32,
  );
  const deckMat = new THREE.MeshStandardMaterial({
    map: meshTex,
    transparent: true,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
    roughness: 0.4,
    metalness: 0.6,
  });

  const GC = new Map();
  const geo = (k, f) => {
    let g = GC.get(k);
    if (!g) {
      g = f();
      GC.set(k, g);
    }
    return g;
  };
  const BOX = (w, h, d) =>
    geo(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
  const CYL = (r, h, s = 10) =>
    geo(`c${r}|${h}|${s}`, () => new THREE.CylinderGeometry(r, r, h, s));
  const PLN = (w, h, vs) =>
    geo(`p${w}|${h}|${vs}`, () => {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(
          i,
          uv.getX(i) * (vs ? 1 : w / 2),
          uv.getY(i) * (vs ? h / 2 : h / 2),
        );
      }
      return g;
    });
  let GHOST = false;
  let TAG = null;
  function M(parent, g, m, x, y, z, o) {
    const me = new THREE.Mesh(g, m);
    me.position.set(x, y, z);
    if (o) {
      if (o.ry) me.rotation.y = o.ry;
      if (o.rx) me.rotation.x = o.rx;
      if (o.rz) me.rotation.z = o.rz;
    }
    me.castShadow = !GHOST && !(o && o.ns);
    me.receiveShadow = !GHOST;
    if (GHOST || (o && o.nopick)) me.userData.noPick = true;
    else if (TAG) me.userData.part = TAG; // what a click on this mesh designates
    parent.add(me);
    return me;
  }

  const autoLabels = [],
    autoLines = new THREE.Group();
  measG.add(autoLines);
  function addLabel(store, pos, text, cls) {
    const e = document.createElement("div");
    e.className = "lbl " + cls;
    e.textContent = text;
    ovRoot.appendChild(e);
    const o = { pos, el: e };
    store.push(o);
    return o;
  }
  function clearLabels(store) {
    store.forEach((o) => o.el.remove());
    store.length = 0;
  }

  function postObj(g, mt, x, z, H, y0, ghost, slotType) {
    M(g, BOX(D.sx, H - y0, D.sz), mt.post, x, y0 + (H - y0) / 2, z);
    if (ghost) return;
    const sm = slotMat(slotType),
      h = H - y0 - 4;
    const faces = [
      [D.sx / 2 + 0.02, 0, Math.PI / 2, D.sz],
      [-D.sx / 2 - 0.02, 0, -Math.PI / 2, D.sz],
      [0, D.sz / 2 + 0.02, 0, D.sx],
      [0, -D.sz / 2 - 0.02, Math.PI, D.sx],
    ];
    for (const [dx, dz, ry, w] of faces) {
      M(g, PLN(w, h, true), sm, x + dx, y0 + 2 + h / 2, z + dz, {
        ry,
        ns: 1,
        nopick: 1,
      });
    }
  }
  function buildRow(ghost, ri) {
    GHOST = ghost;
    const mt = ghost ? MG : MS;
    const g = new THREE.Group(),
      bays = S.bays,
      { sx, sz, Dp, H, beamLen, gap } = D;
    const pd = plateDims();
    const shimH = S.shims * 0.0625,
      y0 = shimH + pd.t;
    const pitch = beamLen + sx;
    const xs = [];
    for (let i = 0; i <= bays; i++) xs.push((i - bays / 2) * pitch);
    const frameBolts =
      !ghost &&
      S.braceConn === "bolted" &&
      D.frames * (D.bl.hs.length + D.bl.ds.length) < 500;
    for (let i = 0; i <= bays; i++) {
      const x = xs[i];
      // Height of this frame: the row-end frame of a left/right bay follows the product, the others the middle rule.
      const isEnd = (S.bayType === "left" && i === 0) || (S.bayType === "right" && i === bays);
      const Hi = isEnd ? D.Hend : D.endBay ? D.Hmid : H;
      const blI = Hi === H ? D.bl : braceLayout(Hi, gap, S.brace, S.panel);
      const frameTag = (TAG = { type: "frame", level: 0, pos: i });
      for (const s of [-1, 1]) {
        const z = (s * (Dp - sz)) / 2;
        postObj(g, mt, x, z, Hi, y0, ghost, S.slot);
        M(g, BOX(pd.x, pd.t, pd.z), mt.plate, x, shimH + pd.t / 2, z);
        if (S.shims > 0)
          M(g, BOX(pd.x - 0.3, shimH, pd.z - 0.3), mt.shim, x, shimH / 2, z);
        if (S.plate === "C" && !ghost) {
          for (const sg of [-1, 1])
            M(
              g,
              BOX(0.5, 3, pd.z * 0.7),
              mt.plate,
              x + sg * (sx / 2 + 0.25),
              y0 + 1.5,
              z,
            );
        }
        if (!ghost) {
          const ad = D.anchor.d,
            pos =
              pd.n === 2
                ? [
                    [0, -1],
                    [0, 1],
                  ]
                : [
                    [-1, -1],
                    [1, -1],
                    [-1, 1],
                    [1, 1],
                  ];
          for (const [px, pz] of pos) {
            const bx = x + px * (pd.x / 2 - 1.25),
              bz = z + pz * (pd.z / 2 - 1.25);
            M(g, CYL(ad / 2, 1.3, 8), mt.anchor, bx, y0 + 0.65, bz);
            M(
              g,
              CYL(ad * 0.8, ad * 0.9, 6),
              mt.anchor,
              bx,
              y0 + ad * 0.45 + 0.1,
              bz,
            );
          }
          const wantGuard = S.guard !== "none" && isEnd;
          if (wantGuard && (s === 1 || S.guardWhere === "both")) {
            TAG = { type: "guard", level: 0 };
            guard(g, x, z, s);
            TAG = frameTag;
          }
        }
      }
      const bs = D.bsec,
        gz = gap / 2;
      // A bolted brace goes into the post: its end sits between the two side walls, and the bolt passes through both of
      // them and the brace (head on one side, nut on the other). A welded brace stops against the post.
      const bolted = S.braceConn === "bolted";
      const into = bolted ? Math.min(0.9, sz * 0.3) : 0, // from the inner face of the post to the bolt
        end = gz + (bolted ? into + 0.45 : 0);
      for (const y of blI.hs) M(g, BOX(bs.w, bs.h, 2 * end), mt.brace, x, y, 0);
      for (const d of blI.ds) {
        const a = new THREE.Vector3(0, d.y0, -end * d.dir),
          b = new THREE.Vector3(0, d.y1, end * d.dir),
          v = b.clone().sub(a),
          L = v.length();
        const m = M(g, BOX(bs.w, L, bs.h), mt.brace, x, (d.y0 + d.y1) / 2, 0);
        m.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          v.normalize(),
        );
      }
      if (frameBolts) {
        // One bolt for each place where braces meet a post (braces that meet at the same point share it).
        const joints = new Map();
        const joint = (y, side) => joints.set(`${y.toFixed(2)}:${side}`, [y, side * (gz + into)]);
        for (const y of blI.hs) for (const side of [-1, 1]) joint(y, side);
        for (const d of blI.ds) {
          joint(d.y0, -d.dir);
          joint(d.y1, d.dir);
        }
        for (const [y, z] of joints.values()) {
          for (const face of [-1, 1]) M(g, CYL(0.62, 0.08, 16), mt.anchor, x + face * (sx / 2 + 0.04), y, z, { rz: Math.PI / 2, ns: 1 }); // washers
          M(g, CYL(0.45, 0.35, 6), mt.anchor, x + sx / 2 + 0.25, y, z, { rz: Math.PI / 2, ns: 1 }); // head
          M(g, CYL(0.45, 0.4, 6), mt.anchor, x - sx / 2 - 0.28, y, z, { rz: Math.PI / 2, ns: 1 }); // nut
          M(g, CYL(0.2, 0.3, 10), mt.anchor, x - sx / 2 - 0.58, y, z, { rz: Math.PI / 2, ns: 1 }); // end of the thread
        }
      }
    }
    TAG = null;
    function guard(g, x, z, s) {
      const t = S.guard,
        h = t === "ennat" ? ENNAT_H : S.guardH;
      if (t === "wrap") {
        M(g, BOX(sx + 2.4, h, sz + 2.4), mt.guard, x, h / 2, z);
      } else if (t === "ennat") {
        // ENNAT Rack Protector: moulded black rubber body wrapping the aisle face and the two sides of the upright,
        // with yellow chevron bands on the face.
        const m = D.guardModel,
          zf = z + s * (sz / 2 + 0.9);
        M(g, BOX(m.w, h, 1.8), mt.guardDark, x, h / 2, zf);
        for (const e of [-1, 1])
          M(g, BOX(0.9, h, sz + 1.4), mt.guardDark, x + e * (m.w / 2 - 0.45), h / 2, z + s * 0.3);
        for (let q = 0; q < 5; q++)
          M(g, BOX(m.w - 1.2, 1.5, 0.4), mt.guard, x, ((q + 0.5) * h) / 5, zf + s * 0.95);
      } else if (t === "angle") {
        M(g, BOX(sx + 3, h, 0.4), mt.guard, x, h / 2, z + s * (sz / 2 + 1.2));
        for (const e of [-1, 1])
          M(
            g,
            BOX(0.4, h, 4),
            mt.guard,
            x + e * (sx / 2 + 1.3),
            h / 2,
            z + s * (sz / 2 - 0.3),
          );
      } else {
        for (const e of [-1, 1])
          M(
            g,
            BOX(2, h, 2),
            mt.guard,
            x + e * (sx / 2 + 3),
            h / 2,
            z + s * (sz / 2 + 5),
          );
        M(g, BOX(sx + 8, 2, 2), mt.guard, x, h - 1, z + s * (sz / 2 + 5));
        M(g, BOX(sx + 8, 2, 2), mt.guard, x, h * 0.5, z + s * (sz / 2 + 5));
        for (const e of [-1, 1])
          M(
            g,
            BOX(2, 2, 5),
            mt.guard,
            x + e * (sx / 2 + 3),
            h - 1,
            z + s * (sz / 2 + 2.5),
          );
      }
    }
    const bz = (Dp - sz) / 2,
      np = D.deckN;
    const pallets = !ghost;
    const detail = D.rows * bays * D.n * (D.B + 1) < 350;
    for (let b = 0; b < bays; b++) {
      const xl = xs[b],
        cx = xl + pitch / 2,
        x0 = xl + sx / 2;
      for (let k = 1; k <= D.B; k++) {
        const L = D.lv[k];
        TAG = { type: "beam", level: k };
        for (const s of [-1, 1]) {
          const z = s * bz;
          if (D.bType === "cchan") {
            // C beam: a web on the outside and a top and a bottom flange opening towards the bay.
            M(g, BOX(D.clearOpen, D.beamH, 0.3), mt.beam, cx, L.top - D.beamH / 2, z + s * (D.beamW / 2 - 0.15));
            for (const fy of [0.15, D.beamH - 0.15])
              M(g, BOX(D.clearOpen, 0.3, D.beamW), mt.beam, cx, L.top - fy, z);
          } else {
            // Continuous (box) beam, or step beam: the box with a lower ledge on the inside that carries the deck.
            M(g, BOX(D.clearOpen, D.beamH, D.beamW), mt.beam, cx, L.top - D.beamH / 2, z);
          }
          if (D.bType === "step") {
            M(g, BOX(D.clearOpen, 0.3, 1.8), mt.beam, cx, L.top - D.beamH * 0.55, z - s * (D.beamW / 2 + 0.9));
            M(g, BOX(D.clearOpen, D.beamH * 0.55, 0.3), mt.beam, cx, L.top - D.beamH * 0.275, z - s * (D.beamW / 2 + 1.65));
          }
          for (const e of [-1, 1]) {
            // The bracket that fixes the beam to the frame is the same for every beam type: an angle with a corner. One
            // face covers the inner face of the post (the beam is fixed to it), the other is bent at 90 degrees round the
            // post and covers its slotted face, with hex bolts in the part that goes down along the frame under the beam.
            // Only the height changes: the C beam bracket is twice the height of the beam (it goes down under it); for the
            // other beams it has the height of the beam.
            const xe = cx + e * (D.clearOpen / 2);
            const isC = D.bType === "cchan";
            const plateH = isC ? D.beamH * 2 : D.beamH;
            const plateTop = isC ? L.top + 0.25 : L.top;
            const lower = isC ? plateH - (D.beamH + 0.25) : 0;
            const plateY = plateTop - plateH / 2;
            const zB = z + s * (sz / 2 + 0.175);
            M(g, BOX(0.35, plateH, sz), mt.beam, xe - e * 0.18, plateY, z, { ns: 1 });
            M(g, BOX(sx, plateH, 0.35), mt.beam, xe + e * (sx / 2), plateY, zB, { ns: 1 });
            M(g, BOX(0.35, plateH, 0.35), mt.beam, xe - e * 0.005, plateY, zB, { ns: 1 });
            if (!ghost) {
              // The bolt holes on the slotted face: 4 for a C beam, 2 for the other beams. What sits in each hole depends
              // on the safety pin: nothing, a drop-in pin, a bolt of the bolt-lock pin, or a heavy-duty pin with its retainer.
              const nH = isC ? 4 : 2;
              const rh = Math.min(0.6, plateH / (nH * 2.6));
              const xh = xe + e * (sx / 2);
              const zh = z + s * (sz / 2 + 0.35);
              for (let q = 0; q < nH; q++) {
                const yh = plateTop - (plateH * (q + 0.5)) / nH;
                M(g, CYL(rh * 0.85, 0.05, 12), mt.guardDark, xh, yh, zh + s * 0.03, { rx: Math.PI / 2, ns: 1 });
                if (S.safety === "drop") {
                  M(g, CYL(0.16, 1.2, 6), mt.hw, xh, yh, zh + s * 0.6, { rx: Math.PI / 2, ns: 1 });
                  M(g, CYL(rh, 0.14, 12), mt.hw, xh, yh, zh + s * 1.25, { rx: Math.PI / 2, ns: 1 });
                } else if (S.safety === "lock" || S.safety === "hd") {
                  M(g, CYL(rh, 0.5, 6), mt.hw, xh, yh, zh + s * 0.3, { rx: Math.PI / 2, ns: 1 });
                  if (S.safety === "hd") M(g, CYL(rh * 1.3, 0.12, 12), mt.hw, xh, yh, zh + s * 0.62, { rx: Math.PI / 2, ns: 1 });
                }
              }
            }
          }
        }
        // Waterfall: the mesh covers the beams and its wires bend down over the outside of each beam. Drop-in: the
        // mesh lies between the beams, its wires bend down along the inside. On a step beam it rests on the two
        // ledges, between the tubes.
        const zspan =
          D.bType === "step" ? 2 * bz - D.beamW + 3.4 : S.deckMount === "inside" ? 2 * bz - D.beamW - 0.2 : D.deckDepth;
        TAG = { type: "deck", level: k };
        if (L.deck === "wire") {
          const w = (D.clearOpen - (np - 1) * 0.4) / np;
          for (let p = 0; p < np; p++) {
            const px = x0 + w / 2 + p * (w + 0.4);
            if (ghost) {
              M(g, geo(`pg${w}|${zspan}`, () => new THREE.PlaneGeometry(w, zspan)), mt.deck, px, L.top + 0.1, 0, { rx: -Math.PI / 2, ns: 1 });
            } else {
              const yd = L.top + 0.1;
              // The wire mesh deck is made of real wires: the cross wires (across the beams) are one piece each: they lie
              // on the top of the beam, go out past the outer face (waterfall) or stop at the inner face (drop-in), bend
              // down with a rounded corner and bend back in an L at the bottom. So there are as many wires going down as
              // there are cross wires. The long wires lie just under them.
              const waterfall = D.bType !== "step" && S.deckMount !== "inside";
              const drop = D.bType === "step" ? 1.6 : S.deckMount === "inside" ? 2.2 : 2.6;
              const off = waterfall ? 0.6 : 0.1; // how far the vertical wire stands off the face of the beam
              const zo = waterfall ? bz + D.beamW / 2 + off : D.bType === "step" ? zspan / 2 - 0.1 : zspan / 2 - 0.2;
              const nf = Math.max(2, Math.round(w / 4));
              const panelKey = `wp${w.toFixed(2)}|${zo.toFixed(2)}|${drop}|${off}|${waterfall ? 1 : 0}|${nf}`;
              const panel = geo(panelKey, () => {
                const t = 0.18,
                  r = 0.45,
                  parts = [];
                const seg = (xx, p, q) => {
                  const dz = q[0] - p[0],
                    dy = q[1] - p[1];
                  const bg = new THREE.BoxGeometry(t, Math.hypot(dz, dy) + t, t);
                  bg.rotateX(Math.atan2(dz, dy));
                  bg.translate(xx, (p[1] + q[1]) / 2, (p[0] + q[0]) / 2);
                  return bg;
                };
                const end = waterfall ? zo - off - 0.05 : zo - 0.9; // where the L at the bottom stops
                for (let i = 0; i < nf; i++) {
                  const xx = -w / 2 + ((i + 0.5) * w) / nf;
                  parts.push(seg(xx, [-(zo - r), 0], [zo - r, 0]));
                  for (const sg of [-1, 1]) {
                    // the rounded corner is a short diagonal, then the drop, then the same at the bottom (the L)
                    const pts = [[sg * (zo - r), 0], [sg * zo, -r], [sg * zo, -drop + r], [sg * (zo - r), -drop], [sg * end, -drop]];
                    for (let k = 0; k < pts.length - 1; k++) parts.push(seg(xx, pts[k], pts[k + 1]));
                  }
                }
                for (let z = -(zo - 1); z <= zo - 1 + 1e-6; z += 2) parts.push(new THREE.BoxGeometry(w, t, t).translate(0, -t, z));
                return mergeGeometries(parts);
              });
              M(g, panel, mt.deck, px, yd, 0, { ns: 1 });
              // The channels under the wire that carry the pallet across the two beams.
              // They are flat bars; their ends bend down over the beam like the wires do, with an L at the bottom.
              for (const ex of [-1, 1]) {
                const cxp = px + ex * (w / 2 - 6);
                M(g, BOX(1.4, 0.5, 2 * zo), mt.deck, cxp, yd - 0.3, 0, { ns: 1 });
                for (const sg of [-1, 1]) {
                  M(g, BOX(1.4, drop, 0.25), mt.deck, cxp, yd - drop / 2 - 0.05, sg * (zo + 0.1), { ns: 1 });
                  M(g, BOX(1.4, 0.25, off + 0.2), mt.deck, cxp, yd - drop + 0.1, sg * (zo - (off + 0.2) / 2 + 0.2), { ns: 1 });
                }
              }
            }
          }
        }
        if (L.deck === "bars") {
          const px = D.palletXAt(k),
            ss = D.skusAt(k);
          for (let p = 0; p < D.n; p++) {
            const pcx = x0 + px[p];
            for (const e of [-1, 1])
              M(
                g,
                BOX(1.5, 1, Dp - sz + 2),
                mt.spacer,
                pcx + e * (ss[p % ss.length].pw) * 0.33,
                L.top + 0.5,
                0,
              );
          }
        }
        if (pallets) {
          const px = D.palletXAt(k),
            ss = D.skusAt(k);
          for (let p = 0; p < D.n; p++) {
            TAG = { type: "load", level: k, pos: p };
            pallet(g, x0 + px[p], L.base, b + k + p, detail, ss[p % ss.length]);
          }
        }
        TAG = null;
      }
      const L0 = D.lv[0];
      if (L0.org && !ghost) {
        const L = L0;
        // Hanging store organizer: columns of open fabric bins hang under the beam above on aluminium rails.
        const cols = S.orgCols === "auto" ? Math.max(2, Math.round(D.clearOpen / 12)) : Math.max(1, +S.orgCols);
        const cw = D.clearOpen / cols;
        const rh = S.orgBinH;
        const rows = organizerRows();
        MS.orgFabric.color.set(ORG_COLORS[S.orgColor]);
        const topY = L.base + L.open - 3; // just under the beam above
        const depth = Dp - sz - 4;
        const hh = rows * rh;
        // The rails along the beam, and a trolley over each column.
        for (const rz of [-1, 1]) M(g, BOX(D.clearOpen, 1.2, 1.2), MS.orgRail, cx, topY + 0.6, rz * (depth / 2 - 1), { ns: 1 });
        for (let q = 0; q < cols; q++) {
          const bx = x0 + (q + 0.5) * cw;
          M(g, BOX(cw - 1, 1.6, depth), MS.orgRail, bx, topY + 1.5, 0, { ns: 1 });
          // Fabric column: back, two sides, and the shelves between the rows.
          M(g, BOX(cw - 0.6, hh, 0.4), MS.orgFabric, bx, topY - hh / 2, -depth / 2 + 0.3, { ns: 1 });
          for (const sx of [-1, 1]) M(g, BOX(0.4, hh, depth), MS.orgFabric, bx + sx * (cw / 2 - 0.5), topY - hh / 2, 0, { ns: 1 });
          for (let r = 0; r <= rows; r++) M(g, BOX(cw - 0.6, 0.4, depth), MS.orgFabric, bx, topY - r * rh, 0, { ns: 1 });
          for (let r = 0; r < rows; r++) {
            const by = topY - (r + 0.5) * rh;
            if ((q * 3 + r * 5) % 4 !== 0) M(g, BOX(cw - 3, rh - 5, depth * 0.55), MS.orgLabel, bx, by - 1, 0, { ns: 1 });
            M(g, BOX(cw - 4, 1.8, 0.2), MS.orgLabel, bx, by + rh * 0.3, depth / 2 + 0.2, { ns: 1 });
          }
        }
      }
      if (pallets && S.floorLoad && !D.lv[0].org) {
        const tun = D.tunnels.includes(b),
          px = D.palletXAt(0),
          ss = D.skusAt(0);
        for (let p = 0; p < D.n; p++) {
          if (tun && p < D.rem) continue;
          TAG = { type: "load", level: 0, pos: p };
          pallet(g, x0 + px[p], 0, b + p, detail, ss[p % ss.length]);
        }
        TAG = null;
      }
      if (!ghost && D.tunnels.includes(b)) {
        const h = D.lv[1].under;
        const m = M(
          g,
          BOX(D.clearOpen, h, Dp - sz),
          new THREE.MeshBasicMaterial({
            color: COL.tunnel,
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
          }),
          cx,
          h / 2,
          0,
          { ns: 1, nopick: 1 },
        );
        const e = new THREE.LineSegments(
          new THREE.EdgesGeometry(m.geometry),
          new THREE.LineBasicMaterial({ color: COL.tunnel }),
        );
        e.position.copy(m.position);
        e.userData.noPick = true;
        g.add(e);
      }
    }
    /** The units of a load drawn like the SKU Wizard: boxes with the carton textures, open totes, filled bags. */
    function units(g, k, x, y) {
      const kind = k.packaging === "tote" ? "tote" : k.packaging === "bag" ? "bag" : "box";
      const set = unitKit(kind, Math.max(0, SKUS.findIndex((s) => s.id === k.id)));
      const mesh = new THREE.InstancedMesh(set.geometry, set.material, k.units.length);
      const m = new THREE.Matrix4(),
        q = new THREE.Quaternion(),
        pos = new THREE.Vector3(),
        sc = new THREE.Vector3();
      k.units.forEach((u, i) => {
        m.compose(pos.set(x + u.position[0], y + u.position[1], u.position[2]), q, sc.set(...u.size));
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (TAG && !ghost) mesh.userData.part = TAG;
      g.add(mesh);
    }
    function pallet(g0, x, y, seed, detail, sku) {
      // The pallet and its load are one unit: when the loads are hidden, the pallet goes with them.
      if (!V.loads) return;
      const k = sku || D.skus[seed % D.skus.length],
        ph = k.palletType === "none" ? 0 : k.palletH > 0 ? k.palletH : 5.5,
        plen = k.palletL > 0 ? k.palletL : k.l,
        pdep = k.palletW > 0 ? k.palletW : k.w;
      // The unit keeps the orientation of the SKU Wizard and is turned by 90 degrees when the chosen
      // side (short side = standard) must face the aisle.
      const g = new THREE.Group();
      g.position.set(x, y, 0);
      g.rotation.y = k.turn ? Math.PI / 2 : 0;
      g0.add(g);
      x = 0;
      y = 0;
      const pw = k.turn ? k.pd : k.pw,
        pd = k.turn ? k.pw : k.pd;
      const name = (k.name || "") + " " + (k.id || "");
      const type =
        k.palletType === "chep" || k.palletType === "chep-plastic"
          ? k.palletType
          : /plastic/i.test(name)
            ? "chep-plastic"
            : /chep/i.test(name)
              ? "chep"
              : "wood";
      // Same pallet geometry as the SKU Wizard (pallet-load.ts).
      const dims = {
        palletLength: plen * 1000,
        palletWidth: pdep * 1000,
        palletHeight: ph * 1000,
      };
      // A SKU without a pallet: nothing is drawn under the load.
      const parts =
        k.palletType === "none"
          ? []
          : type === "chep"
          ? chepWoodPalletParts(dims, 1)
          : type === "chep-plastic"
            ? chepPlasticPalletParts(dims)
            : palletBoards(dims, palletStyleOf(type));
      for (const part of parts) {
        const [w, h, d] = part.size,
          [px, py, pz] = part.position;
        M(g, BOX(w, h, d), part.tone === "wood" ? MS.palletWood : part.tone === "dark" ? MS.palletBlueDark : type === "chep-plastic" ? MS.palletPlastic : MS.palletBlue,
          x + px, y + py, pz, { ns: 1 });
      }
      if (k.units && !ghost)
        units(g, k, x, y + 0);
      else
        M(
          g,
          BOX(pw - 0.8, k.h - ph, pd - 0.8),
        (k.packaging === "bag" ? loadMatsBag : loadMats)[
          Math.max(0, SKUS.findIndex((s) => s.id === k.id)) % loadMats.length
        ],
        x,
        y + ph + (k.h - ph) / 2,
        0,
      );
    }
    return { g, xs };
  }
  function buildAssembly(ghost) {
    const g = new THREE.Group();
    const zc = D.b2b ? [-(D.Dp + D.flue) / 2, (D.Dp + D.flue) / 2] : [0];
    let xs;
    zc.forEach((z, ri) => {
      const r = buildRow(ghost, ri);
      r.g.position.z = z;
      if (D.b2b && ri === 0) r.g.scale.z = -1;
      g.add(r.g);
      xs = r.xs;
    });
    if (D.b2b) {
      GHOST = ghost;
      const mt = ghost ? MG : MS,
        per = D.H <= 192 ? 2 : D.H <= 288 ? 3 : 4;
      const ys = [];
      for (let q = 0; q < per; q++)
        ys.push(D.H - 4 - q * ((D.H - 30) / Math.max(1, per - 1)));
      for (const x of xs)
        for (const y of ys)
          for (const s of [-1, 1])
            M(g, BOX(2, 3, D.flue + 0.2), mt.spacer, x, y, 0, { ns: 1 });
    }
    return { g, xs };
  }
  function build() {
    content.clear();
    GC.forEach((x) => x.dispose());
    GC.clear();
    clearLabels(autoLabels);
    autoLines.clear();
    const sol = buildAssembly(false);
    content.add(sol.g);
    if (S.tie !== "none") {
      const gh = buildAssembly(true);
      gh.g.scale.z = -1;
      gh.g.position.z = 2 * D.zmax + S.aisle;
      content.add(gh.g);
      GHOST = false;
      const t = new THREE.Group();
      for (const x of sol.xs)
        M(
          t,
          BOX(2, 3.5, S.aisle + 2),
          MS.tie,
          x,
          D.H - 3,
          D.zmax + S.aisle / 2,
        );
      content.add(t);
    }
    if (grid) {
      env.remove(grid);
      grid.geometry.dispose();
    }
    const ext =
      Math.ceil(
        (Math.max(
          D.length,
          D.width + (S.tie !== "none" ? S.aisle + D.width : 0),
        ) +
          300) /
          24,
      ) * 24;
    grid = new THREE.GridHelper(
      ext * 2,
      ext / 6,
      THEMES[THEME].g1,
      THEMES[THEME].g2,
    );
    grid.position.y = 0.02;
    grid.userData.noPick = true;
    env.add(grid);
    const box = new THREE.Box3().setFromObject(content),
      c = box.getCenter(new THREE.Vector3()),
      r = box.getSize(new THREE.Vector3()).length();
    sun.position.set(c.x + r * 0.5, r * 1.1, c.z + r * 0.7);
    sun.target.position.copy(c);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -r * 0.62;
    sc.right = sc.top = r * 0.62;
    sc.near = 1;
    sc.far = r * 3;
    sc.updateProjectionMatrix();
    sun.target.updateMatrixWorld();
    const L2 = D.length / 2,
      zf = D.zmax;
    if (V.dims) {
      const dim = (a, b, t) => {
        addDim(
          autoLines,
          autoLabels,
          new THREE.Vector3(...a),
          new THREE.Vector3(...b),
          "#4db8ad",
          "dim",
          t,
        );
      };
      dim([-L2, 0, zf + 16], [L2, 0, zf + 16], `Length ${D.length.toFixed(1)}"`);
      dim(
        [-L2 - D.sx / 2 - 16, 0, -zf],
        [-L2 - D.sx / 2 - 16, 0, zf],
        `Depth ${D.width.toFixed(1)}"`,
      );
      dim(
        [-L2 - D.sx / 2 - 16, 0, zf],
        [-L2 - D.sx / 2 - 16, D.H, zf],
        `Height ${D.H}"`,
      );
      dim(
        [-L2 + D.sx, 0, zf + 6],
        [-L2 + D.sx + D.clearOpen, 0, zf + 6],
        `Clear ${D.clearOpen.toFixed(1)}"`,
      );
    }
    if (V.tags) {
      const pitch = D.beamLen + D.sx;
      const rowsZ = D.b2b
        ? [
            [-(D.Dp + D.flue) / 2 - D.Dp / 2 - 38],
            [(D.Dp + D.flue) / 2 + D.Dp / 2 + 38],
          ]
        : [[D.Dp / 2 + 38]];
      rowsZ.forEach(([z]) => {
        for (let b = 0; b < S.bays; b++)
          addLabel(
            autoLabels,
            new THREE.Vector3((b - S.bays / 2 + 0.5) * pitch, 0.5, z),
            "Bay " + (b + 1),
            "tag",
          );
      });
    }
  }
  function addDim(group, store, a, b, color, cls, text, extra) {
    const geoL = new THREE.BufferGeometry().setFromPoints([a, b]);
    const l = new THREE.Line(
      geoL,
      new THREE.LineBasicMaterial({
        color,
        depthTest: false,
        transparent: true,
      }),
    );
    l.renderOrder = 20;
    l.userData.noPick = true;
    const p = new THREE.Points(
      new THREE.BufferGeometry().setFromPoints([a, b]),
      new THREE.PointsMaterial({
        color,
        size: 8,
        sizeAttenuation: false,
        depthTest: false,
        transparent: true,
      }),
    );
    p.renderOrder = 21;
    p.userData.noPick = true;
    group.add(l, p);
    const lab = addLabel(
      store,
      a.clone().add(b).multiplyScalar(0.5),
      text,
      cls,
    );
    return { l, p, lab };
  }
  let pending = 0,
    keepView = false,
    framed = "";
  function schedule3D() {
    if (disposed || pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      if (disposed) return;
      build();
      paint();
      // A rack that changed size is framed again, seen from the same side; not while it is edited in the view.
      const size = [D.length, D.width, D.H].map(Math.round).join("x");
      if (framed && framed !== size && !keepView) view("fit");
      framed = size;
      keepView = false;
    });
  }

  function view(v) {
    if (disposed) return;
    if (pending) {
      cancelAnimationFrame(pending);
      pending = 0;
      build();
    }
    const box = new THREE.Box3().setFromObject(content);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()),
      s = box.getSize(new THREE.Vector3());
    // The rack fits the narrower side of the view: the view is often higher than wide.
    const tall = THREE.MathUtils.degToRad(camera.fov / 2),
      half = Math.min(tall, Math.atan(Math.tan(tall) * camera.aspect));
    const r = s.length() / 2,
      dist = (r / Math.sin(half)) * 0.95;
    const dirs = {
      iso: [1, 0.62, 1.15],
      front: [0, 0.12, 1],
      side: [1, 0.12, 0],
      top: [0, 1, 0.0001],
    };
    if (v === "fit") {
      const d = camera.position.clone().sub(controls.target).normalize();
      camera.position.copy(c).add(d.multiplyScalar(dist));
    } else
      camera.position
        .copy(c)
        .add(new THREE.Vector3(...(dirs[v] || dirs.iso)).normalize().multiplyScalar(dist));
    controls.target.copy(c);
    camera.near = dist / 200;
    camera.far = dist * 30;
    camera.updateProjectionMatrix();
    controls.update();
  }

  /* resize + loop */
  function resize() {
    if (disposed) return;
    const r = vp.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(vp);
  resize();
  const tmp = new THREE.Vector3();
  function placeLabels(store) {
    const r = vp.getBoundingClientRect();
    for (const o of store) {
      tmp.copy(o.pos).project(camera);
      const vis =
        tmp.z < 1 &&
        tmp.z > -1 &&
        Math.abs(tmp.x) < 1.1 &&
        Math.abs(tmp.y) < 1.1;
      o.el.style.display = vis ? "" : "none";
      if (vis)
        o.el.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * r.width}px,${(-tmp.y * 0.5 + 0.5) * r.height}px) translate(-50%,-50%)`;
    }
  }
  let loopRAF = 0;
  function loop() {
    if (disposed) return;
    controls.update();
    renderer.render(scene, camera);
    placeLabels(autoLabels);
    placeLabels(measLabels);
    placeLabels(liveLabels);
    placeLabels(cursorLabels);
    loopRAF = requestAnimationFrame(loop);
  }

  /* =====================================================================
   EDITING IN THE VIEW: pick a part, drag a beam, change a level
   ===================================================================== */
  const markG = new THREE.Group();
  measG.add(markG);
  let selected = null, // { type, level, pos }
    selectedAt = { x: 0, y: 0 },
    hovered = null,
    grab = null; // a press on a part: a click, or the drag of a beam
  // a beam and its deck are the same pick; loads and frames are told apart by their place
  const kindOf = (a) => (a.type === "deck" ? "beam" : a.type);
  const same = (a, b) => !!a && !!b && kindOf(a) === kindOf(b) && a.level === b.level && (!["load", "frame"].includes(a.type) || a.pos === b.pos);
  const draggable = (part) => part?.type === "beam" || part?.type === "frame";
  /** The height of one frame: the row-end frame of an end bay follows the product, the others the middle rule. */
  const frameHeight = (i) => ((S.bayType === "left" && i === 0) || (S.bayType === "right" && i === S.bays) ? D.Hend : D.endBay ? D.Hmid : D.H);
  const STEP = 12; // the frames come in steps of a foot
  function setFrameHeight(height) {
    if (!(+height > 0)) return;
    edit(() => (S.frameH = +height));
  }
  /** The boxes around a part, one for each row of the rack. */
  function boxesOf(part) {
    const rows = new Map();
    content.traverse((o) => {
      if (!o.isMesh || !same(o.userData.part, part)) return;
      let row = o;
      while (row.parent && row.parent.parent && row.parent.parent !== content) row = row.parent;
      const box = rows.get(row.uuid) ?? new THREE.Box3();
      box.expandByObject(o);
      rows.set(row.uuid, box);
    });
    return [...rows.values()];
  }
  function paint() {
    markG.children.slice().forEach((o) => {
      markG.remove(o);
      o.geometry.dispose();
      o.material.dispose();
    });
    if (V.measure) return;
    for (const [part, color, fill] of [
      [hovered && !same(hovered, selected) ? hovered : null, "#ffc247", 0.1],
      [selected, "#12d6c5", 0.18],
    ]) {
      if (!part) continue;
      for (const box of boxesOf(part)) {
        box.expandByScalar(0.6);
        const size = box.getSize(new THREE.Vector3()),
          at = box.getCenter(new THREE.Vector3());
        const solid = new THREE.BoxGeometry(size.x, size.y, size.z);
        const face = new THREE.Mesh(solid, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: fill, depthWrite: false }));
        const edge = new THREE.LineSegments(new THREE.EdgesGeometry(solid), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true }));
        face.position.copy(at);
        edge.position.copy(at);
        edge.renderOrder = 18;
        face.userData.noPick = edge.userData.noPick = true;
        markG.add(face, edge);
      }
    }
  }
  function partUnder(ev) {
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObject(content, true).find((h) => h.object.visible && !h.object.userData.noPick && h.object.isMesh);
    return hit?.object.userData.part ? { part: hit.object.userData.part, point: hit.point.clone(), rect } : null;
  }
  function selectionInfo() {
    if (!selected || !D || selected.level > S.levels || (selected.level === 0 && selected.type === "beam")) return null;
    if (selected.type === "deck") selected.type = "beam";
    if (selected.type === "frame" && selected.pos > S.bays) return null;
    if (selected.type === "guard" && (S.guard === "none" || S.bayType === "middle")) return null;
    const L = D.lv[selected.level],
      list = D.skusAt(selected.level);
    return {
      ...selected,
      ...selectedAt,
      top: L.top,
      opening: L.open,
      deck: L.deck,
      skus: Array.from({ length: S.pallets }, (_, q) => list[q % list.length].id),
      levels: S.levels,
      frame: selected.type === "frame" ? frameHeight(selected.pos) : 0,
    };
  }
  function selectPart(part, at) {
    selected = part ? { type: part.type, level: part.level, pos: part.pos } : null;
    if (at) selectedAt = at;
    paint();
    notify();
  }
  function edit(change) {
    keepView = true;
    change();
    update();
    paint();
  }
  const openings = () => D.lv.map((l) => l.open);
  function moveLevel(level, delta) {
    const moved = moveBeam(S, openings(), level, delta);
    if (moved.delta) edit(() => (S = moved.config));
  }
  function setLevelTop(level, top) {
    if (level >= 1 && level <= S.levels && Number.isFinite(+top)) moveLevel(level, +top - D.lv[level].top);
  }
  function insertLevel(level) {
    if (S.levels >= 10) return;
    edit(() => (S = addLevel(S, level)));
    selectPart({ type: "beam", level: level + 1 });
  }
  function deleteLevel(level) {
    if (S.levels <= 1 || level < 1) return;
    selected = null;
    edit(() => (S = removeLevel(S, openings(), D.beamH, level)));
  }
  /** The product of one position of a level, or of all its positions (position null). */
  function setLoadSku(level, position, id) {
    if (!SKUS.some((k) => k.id === id) || level < 0 || level > S.levels) return;
    edit(() => {
      if (position === null) S.levelSkus[level] = id;
      else {
        const list = D.skusAt(level);
        const ids = Array.from({ length: S.pallets }, (_, q) => list[q % list.length].id);
        ids[position] = id;
        S.levelSkus[level] = ids;
      }
      if (!S.skuIds.includes(id)) S.skuIds.push(id);
    });
  }
  function removeFloorLoads() {
    selected = null;
    edit(() => (S.floorLoad = false));
  }
  function dragLabel(ev, text) {
    clearLabels(cursorLabels);
    if (!text) return;
    const at = new THREE.Vector3().copy(grab.point);
    at.y += grab.delta;
    const tip = addLabel(cursorLabels, at, "", "snaptip");
    tip.el.className = "snaptip";
    tip.el.textContent = text;
    placeLabels(cursorLabels);
  }
  const onEditDown = (e) => {
    if (disposed) return;
    // pressing on the view takes the keyboard back from the form or the card last used
    document.activeElement?.blur?.();
    if (V.measure || e.button !== 0) return;
    const found = partUnder(e);
    grab = { x: e.clientX, y: e.clientY, part: found?.part ?? null, point: found?.point, delta: 0, dragging: false };
    if (draggable(grab.part)) {
      controls.enabled = false; // the part is held, the view does not turn
      renderer.domElement.setPointerCapture?.(e.pointerId);
      grab.start = structuredClone(S);
      grab.openings = openings();
      grab.height = grab.part.type === "frame" ? frameHeight(grab.part.pos) : 0;
      // the pointer is followed on the upright plane through the point held, facing the camera
      const normal = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
      grab.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal.lengthSq() ? normal : new THREE.Vector3(0, 0, 1), grab.point);
    }
  };
  const onEditMove = (e) => {
    if (V.measure || disposed) return;
    if (!grab) {
      if (e.buttons) return;
      const part = partUnder(e)?.part ?? null;
      renderer.domElement.style.cursor = part ? (draggable(part) || part.type === "deck" ? "ns-resize" : "pointer") : "";
      if (!same(part, hovered) && (part || hovered)) {
        hovered = part;
        paint();
      }
      return;
    }
    if (!draggable(grab.part) || (!grab.dragging && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 5)) return;
    if (!grab.dragging) {
      grab.dragging = true;
      selected = { type: grab.part.type, level: grab.part.level, pos: grab.part.pos };
      hovered = null;
    }
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const on = ray.ray.intersectPlane(grab.plane, new THREE.Vector3());
    if (!on) return;
    const frame = grab.part.type === "frame";
    const step = frame ? STEP : PITCH;
    const wanted = Math.round((on.y - grab.point.y) / step) * step;
    let next, delta;
    if (frame) {
      // never lower than what holds the top beam
      const lowest = Math.ceil((D.lv[D.B].top + 3) / STEP) * STEP;
      const height = Math.max(lowest, grab.height + wanted);
      delta = height - grab.height;
      next = { ...grab.start, frameH: delta ? height : grab.start.frameH };
    } else ({ config: next, delta } = moveBeam(grab.start, grab.openings, grab.part.level, wanted));
    if (delta !== grab.delta) {
      grab.delta = delta;
      recording = false;
      edit(() => (S = structuredClone(next)));
      recording = true;
    }
    const sign = `${grab.delta >= 0 ? "+" : ""}${grab.delta}"`;
    dragLabel(e, frame ? `Frame height ${frameHeight(grab.part.pos)}" (${sign})` : `Level ${grab.part.level} · top ${D.lv[grab.part.level].top.toFixed(1)}" (${sign})`);
  };
  const onEditUp = (e) => {
    if (!grab) return;
    const held = grab;
    grab = null;
    controls.enabled = true;
    if (V.measure || disposed || e.button !== 0) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const at = {
      x: Math.round(Math.max(8, Math.min(rect.width - 258, e.clientX - rect.left + 18))),
      y: Math.round(Math.max(56, Math.min(rect.height - 300, e.clientY - rect.top - 20))),
    };
    if (held.dragging) {
      clearLabels(cursorLabels);
      if (held.delta) {
        past.push(JSON.stringify(held.start)); // the whole drag is one step back
        future.length = 0;
      }
      selectPart(held.part, at);
    } else if (Math.hypot(e.clientX - held.x, e.clientY - held.y) <= 5) selectPart(held.part, at);
  };
  const onEditLeave = () => {
    if (grab || !hovered) return;
    hovered = null;
    paint();
  };

  /* =====================================================================
   MEASURE TOOL (inches, any point, corner / edge-mid snapping)
   ===================================================================== */
  const meas = [],
    measLabels = [],
    liveLabels = [],
    cursorLabels = []; // the marker of what the pointer catches, and what it says
  const ray = new THREE.Raycaster(),
    mouse = new THREE.Vector2();
  let first = null,
    live = null,
    down = null,
    lastEvent = null,
    lockAxis = null, // chosen with the arrows
    shiftAxis = null, // held while Shift is down
    shownAxis = -1;
  const MCOL = "#ffc247";
  const MEAS_START = "<b>Measure</b> – click the first point. The marker says what is caught.";
  const MEAS_SECOND =
    "Click the second point · <b>Shift</b> holds the axis · <b>→</b> length <b>↑</b> height <b>←</b> depth <b>↓</b> free · <b>Esc</b> cancels";
  function setHelp(html) {
    if (V.help === html) return;
    V.help = html;
    notify();
  }
  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  // The true edges of each shape (not the diagonals of its triangles), worked out once.
  const edgeCache = new WeakMap();
  function edgesOf(geometry) {
    let found = edgeCache.get(geometry);
    if (!found) {
      const e = new THREE.EdgesGeometry(geometry, 25);
      found = Float32Array.from(e.attributes.position.array);
      e.dispose();
      edgeCache.set(geometry, found);
    }
    return found;
  }
  function screenOf(point, rect) {
    const q = v3(point).project(camera);
    return q.z > 1 || q.z < -1 ? null : [((q.x + 1) / 2) * rect.width, ((1 - q.y) / 2) * rect.height];
  }
  function firstHit(x, y, rect) {
    mouse.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    return ray
      .intersectObjects([content, floor], true)
      .find((h) => h.object.visible && !h.object.userData.noPick && h.object.isMesh);
  }
  /** Nothing in front of it: a corner behind a post is not caught through the post. */
  function inSight(point, rect) {
    const at = screenOf(point, rect);
    if (!at) return false;
    const hit = firstHit(at[0], at[1], rect);
    return !hit || hit.distance >= camera.position.distanceTo(v3(point)) - 0.8;
  }
  /** The ends, middles and edges near the pointer, from the shapes under it and around it. */
  function snapsAt(cursor, rect, ro, rd) {
    const shapes = new Map();
    for (const [dx, dy] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10], [7, 7], [-7, 7], [7, -7], [-7, -7]]) {
      const hit = firstHit(cursor[0] + dx, cursor[1] + dy, rect);
      if (hit && !hit.object.userData.floor) shapes.set(`${hit.object.uuid}:${hit.instanceId ?? ""}`, hit);
    }
    const list = [];
    const off = (s) => Math.hypot(s[0] - cursor[0], s[1] - cursor[1]);
    for (const { object, instanceId } of shapes.values()) {
      object.updateWorldMatrix(true, false);
      const matrix = object.matrixWorld.clone();
      if (object.isInstancedMesh && instanceId != null) {
        const own = new THREE.Matrix4();
        object.getMatrixAt(instanceId, own);
        matrix.multiply(own);
      }
      const e = edgesOf(object.geometry);
      for (let i = 0; i + 5 < e.length; i += 6) {
        const a = new THREE.Vector3(e[i], e[i + 1], e[i + 2]).applyMatrix4(matrix).toArray(),
          b = new THREE.Vector3(e[i + 3], e[i + 4], e[i + 5]).applyMatrix4(matrix).toArray();
        const sa = screenOf(a, rect),
          sb = screenOf(b, rect);
        if (!sa || !sb || offSegment(cursor, sa, sb) > REACH.endpoint) continue;
        list.push({ kind: "endpoint", point: a, off: off(sa) }, { kind: "endpoint", point: b, off: off(sb) });
        const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        const sm = screenOf(middle, rect);
        if (sm) list.push({ kind: "midpoint", point: middle, off: off(sm) });
        const near = onSegment(ro, rd, a, b),
          sn = screenOf(near, rect);
        if (sn) list.push({ kind: "edge", point: near, off: off(sn) });
      }
    }
    return rankSnaps(list).slice(0, 14).find((c) => inSight(c.point, rect)) ?? null;
  }
  /** What the pointer designates: { p, kind, axis, reference }. */
  function pick(ev) {
    const rect = renderer.domElement.getBoundingClientRect();
    const cursor = [ev.clientX - rect.left, ev.clientY - rect.top];
    const under = firstHit(cursor[0], cursor[1], rect); // leaves the ray on the pointer
    const ro = ray.ray.origin.toArray(),
      rd = ray.ray.direction.toArray();
    const snap = V.snap ? snapsAt(cursor, rect, ro, rd) : null;
    const from = first && first.toArray();
    const locked = from ? (shiftAxis ?? lockAxis) : null;
    if (locked !== null) {
      // on the locked axis: a caught point gives its level, else the pointer slides along the axis
      const free = onAxis(ro, rd, from, locked);
      const point = snap ? levelWith(from, locked, snap.point) : free;
      return point && { p: v3(point), kind: "axis", axis: locked, reference: snap ? snap.kind : null, locked: true };
    }
    if (from && V.snap && (!snap || snap.kind === "edge")) {
      const inferred = inferAxis(ro, rd, from, cursor, (q) => screenOf(q, rect));
      if (inferred) return { p: v3(inferred.point), kind: "axis", axis: inferred.axis };
    }
    if (snap) return { p: v3(snap.point), kind: snap.kind, axis: from ? axisOf(from, snap.point) : -1 };
    return under ? { p: under.point.clone(), kind: "face", axis: from ? axisOf(from, under.point.toArray()) : -1 } : null;
  }
  function deltaText(a, b) {
    return `Length ${Math.abs(b.x - a.x).toFixed(2)}" · Height ${Math.abs(b.y - a.y).toFixed(2)}" · Depth ${Math.abs(b.z - a.z).toFixed(2)}"`;
  }
  function showCursor(h) {
    clearLabels(cursorLabels);
    if (!h) return;
    const mark = addLabel(cursorLabels, h.p, "", "snapmark k-" + h.kind);
    mark.el.className = "snapmark k-" + h.kind;
    const axis = h.axis >= 0 ? AXES[h.axis] : null;
    if (axis && h.kind === "axis") mark.el.style.background = axis.color;
    const name =
      h.kind === "axis"
        ? `${h.locked ? "Locked on" : "On"} ${axis.name.toLowerCase()} axis${h.reference ? ` · level with ${SNAP_NAME[h.reference].toLowerCase()}` : ""}`
        : `${SNAP_NAME[h.kind]}${axis ? ` · on ${axis.name.toLowerCase()} axis` : ""}`;
    const tip = addLabel(cursorLabels, h.p, "", "snaptip");
    tip.el.className = "snaptip";
    const title = document.createElement("b");
    title.textContent = name;
    if (axis) title.style.color = axis.color;
    tip.el.appendChild(title);
    for (const line of first ? [txtOf(first, h.p), deltaText(first, h.p)] : [`${h.p.x.toFixed(1)}", ${h.p.y.toFixed(1)}", ${h.p.z.toFixed(1)}"`]) {
      const span = document.createElement("span");
      span.textContent = line;
      tip.el.appendChild(span);
    }
    placeLabels(cursorLabels);
  }
  function track(ev) {
    const h = pick(ev);
    showCursor(h);
    shownAxis = h ? h.axis : -1;
    if (first && h) updateLive(h.p, h.axis);
    return h;
  }
  const cv = renderer.domElement;
  const onPointerDown = (e) => {
    down = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e) => {
    if (!V.measure || disposed) return;
    lastEvent = { clientX: e.clientX, clientY: e.clientY };
    if (e.buttons) return void clearLabels(cursorLabels); // the view is being turned
    track(e);
  };
  const onPointerLeave = () => {
    lastEvent = null;
    clearLabels(cursorLabels);
  };
  const onPointerUp = (e) => {
    if (
      !V.measure ||
      disposed ||
      !down ||
      e.button !== 0 ||
      Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5
    )
      return;
    const h = pick(e);
    if (!h) return;
    if (!first) {
      first = h.p.clone();
      updateLive(h.p, -1);
      setHelp(MEAS_SECOND);
    } else {
      if (first.distanceTo(h.p) < 0.01) return;
      addMeasure(first, h.p.clone());
      endCurrent();
    }
    track(e);
  };
  cv.addEventListener("pointerdown", onEditDown, true); // before the orbit controls
  cv.addEventListener("pointermove", onEditMove);
  cv.addEventListener("pointerup", onEditUp);
  cv.addEventListener("pointercancel", onEditUp);
  cv.addEventListener("pointerleave", onEditLeave);
  cv.addEventListener("pointerdown", onPointerDown);
  cv.addEventListener("pointermove", onPointerMove);
  cv.addEventListener("pointerup", onPointerUp);
  cv.addEventListener("pointerleave", onPointerLeave);
  function endCurrent() {
    first = null;
    lockAxis = shiftAxis = null;
    clearLive();
    if (V.measure) setHelp(MEAS_START);
  }
  function updateLive(p, axis) {
    clearLive();
    live = addDim(measG, liveLabels, first, p, axis >= 0 ? AXES[axis].color : MCOL, "meas", txtOf(first, p));
  }
  function clearLive() {
    if (live) {
      measG.remove(live.l, live.p);
      live.l.geometry.dispose();
      live.p.geometry.dispose();
      live = null;
    }
    clearLabels(liveLabels);
  }
  function txtOf(a, b) {
    const d = a.distanceTo(b);
    return `${d.toFixed(2)}"  (${ftin(d)})`;
  }
  function addMeasure(a, b) {
    const axis = axisOf(a.toArray(), b.toArray());
    const m = addDim(measG, measLabels, a, b, axis >= 0 ? AXES[axis].color : MCOL, "meas", txtOf(a, b));
    if (axis >= 0) m.lab.el.style.borderColor = AXES[axis].color;
    m.a = a.clone();
    m.b = b.clone();
    m.text = `<b>${txtOf(a, b)}</b><small>${axis >= 0 ? `On ${AXES[axis].name.toLowerCase()} axis` : deltaText(a, b)}</small>`;
    meas.push(m);
    notify();
  }
  function setMeasure(on) {
    V.measure = !!on;
    first = null;
    lockAxis = shiftAxis = null;
    clearLive();
    clearLabels(cursorLabels);
    root.dataset.measure = V.measure ? "on" : "off";
    renderer.domElement.style.cursor = "";
    selected = hovered = null;
    paint();
    V.help = MEAS_START;
    notify();
  }
  function setSnap(on) {
    V.snap = !!on;
    notify();
  }
  function clearMeasure() {
    meas.splice(0).forEach((m) => {
      measG.remove(m.l, m.p);
      m.l.geometry.dispose();
      m.p.geometry.dispose();
    });
    clearLabels(measLabels);
    first = null;
    lockAxis = shiftAxis = null;
    clearLive();
    clearLabels(cursorLabels);
    V.help = MEAS_START;
    notify();
  }
  function removeMeasure(i) {
    const m = meas[i];
    if (!m) return;
    meas.splice(i, 1);
    measG.remove(m.l, m.p);
    m.l.geometry.dispose();
    m.p.geometry.dispose();
    m.lab.el.remove();
    const ix = measLabels.indexOf(m.lab);
    if (ix >= 0) measLabels.splice(ix, 1);
    notify();
  }
  const typing = () => {
    const at = document.activeElement;
    return !!at && (/INPUT|SELECT|TEXTAREA/.test(at.tagName) || /slider|listbox|option|combobox/.test(at.getAttribute("role") || ""));
  };
  const ARROWS = { ArrowRight: 0, ArrowUp: 1, ArrowLeft: 2, ArrowDown: null };
  const onKey = (e) => {
    if (disposed || typing()) return;
    const command = e.ctrlKey || e.metaKey,
      key = e.key.toLowerCase();
    if (command && (key === "z" || key === "y")) {
      e.preventDefault();
      return key === "y" || e.shiftKey ? redo() : undo();
    }
    if (key === "m" && !command) return setMeasure(!V.measure);
    if (!V.measure) {
      if (!selected) return;
      if (e.key === "Escape") return selectPart(null);
      if (selected.type === "guard" && (e.key === "Delete" || e.key === "Backspace")) {
        selected = null;
        return edit(() => (S.guard = "none"));
      }
      if (selected.type === "frame" && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        return setFrameHeight(frameHeight(selected.pos) + (e.key === "ArrowUp" ? STEP : -STEP));
      }
      if (selected.type !== "beam") return;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        return moveLevel(selected.level, e.key === "ArrowUp" ? PITCH : -PITCH);
      }
      if (e.key === "Delete" || e.key === "Backspace") return deleteLevel(selected.level);
      return;
    }
    if (e.key === "Escape") return first ? (endCurrent(), lastEvent && track(lastEvent), undefined) : setMeasure(false);
    if ((e.key === "Backspace" || e.key === "Delete") && meas.length && !first) return removeMeasure(meas.length - 1);
    if (!first) return;
    if (e.key in ARROWS) {
      e.preventDefault();
      lockAxis = ARROWS[e.key];
    } else if (e.key === "Shift" && shiftAxis === null && shownAxis >= 0) shiftAxis = shownAxis;
    else return;
    if (lastEvent) track(lastEvent);
  };
  const onKeyUp = (e) => {
    if (disposed || e.key !== "Shift" || shiftAxis === null) return;
    shiftAxis = null;
    if (lastEvent) track(lastEvent);
  };
  addEventListener("keydown", onKey);
  addEventListener("keyup", onKeyUp);

  /* =====================================================================
   THEME / VISIBILITY / EXPORT / UPDATE / PUBLIC API
   ===================================================================== */
  function setTheme(t) {
    if ((t !== "light" && t !== "dark") || t === THEME) return;
    THEME = t;
    root.dataset.theme = t;
    syncColors();
    try {
      const ps = getComputedStyle(document.documentElement);
      const g = (n) => (ps.getPropertyValue(n) || "").trim();
      THEMES[t] = {
        bg: g("--frame") || THEMES[t].bg,
        floor: g("--background") || THEMES[t].floor,
        g1: g("--border") || THEMES[t].g1,
        g2: g("--line") || THEMES[t].g2,
      };
    } catch (e) {}
    const c = THEMES[t];
    scene.background.set(c.bg);
    floor.material.color.set(c.floor);
    schedule3D();
    notify();
  }
  function setVisibility(k, on) {
    if (k !== "loads" && k !== "dims" && k !== "tags") return;
    V[k] = !!on;
    schedule3D();
    notify();
  }
  function dl(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function getExport() {
    return {
      system: "selective-racking",
      version: 1,
      units: "in/lb",
      config: structuredClone(S),
      skus: SKUS.filter((k) => S.skuIds.includes(k.id)),
      derived: derivedModel(),
      bom: BOMROWS.map((r) => ({ ...r })),
    };
  }
  function exportGLB(onError?: () => void) {
    new GLTFExporter().parse(
      content,
      (b) =>
        dl(
          new Blob([b], { type: "model/gltf-binary" }),
          "selective-rack.glb",
        ),
      () => onError?.(),
      { binary: true },
    );
  }
  function setSkus(skus) {
    SKUS = (Array.isArray(skus) ? skus : [])
      .map((k) => ({
        id: String(k.id),
        ref: k.ref,
        name: k.name || "",
        l: +(k.l ?? k.length),
        w: +(k.w ?? k.width),
        h: +(k.h ?? k.height),
        wt: +(k.wt ?? k.weight),
        palletType: k.palletType,
        packaging: k.packaging,
        palletL: +(k.palletL ?? k.palletLength),
        palletW: +(k.palletW ?? k.palletWidth),
        palletH: +(k.palletH ?? k.palletHeight),
        units: Array.isArray(k.units) && k.units.length ? k.units : undefined,
      }))
      .filter((k) => k.l > 0 && k.w > 0 && k.h > 0);
    addSavedSkus();
    followRenamed();
    S.skuIds = S.skuIds.filter((i) => SKUS.some((k) => k.id === i));
    if (!S.skuIds.length && SKUS[0]) S.skuIds = [SKUS[0].id];
    const validLevelSkus = {};
    Object.entries(S.levelSkus || {}).forEach(([key, value]) => {
      const ids = (Array.isArray(value) ? value : [value]).filter((id) => !!id);
      if (ids.length) validLevelSkus[key] = Array.isArray(value) ? ids : ids[0];
    });
    S.levelSkus = validLevelSkus;
    update();
  }
  function setConfig(c) {
    const old = !!c && c.deckVer !== 2;
    S = Object.assign(structuredClone(DEF), structuredClone(c || {}));
    // Configurations saved before wire mesh became the default deck of every level: they come to it.
    if (old) {
      S.levelDeck = [];
      S.deck = "wire";
    }
    S.deckVer = 2;
    update();
  }
  function describeConfig(c) {
    const shownS = S,
      shownD = D,
      shownSkus = SKUS;
    SKUS = [...SKUS];
    try {
      S = Object.assign(structuredClone(DEF), structuredClone(c || {}));
      if (c && c.deckVer !== 2) {
        S.levelDeck = [];
        S.deck = "wire";
      }
      S.deckVer = 2;
      normalize();
      D = derive();
      D.steel = 0; // the weight of steel comes with the bill of materials, which is not needed here
      // every position of every level, for the measures of the elevation report (not saved with the project)
      const positions = Object.fromEntries(
        D.lv.map((l) => {
          const list = D.skusAt(l.i),
            xs = D.palletXAt(l.i);
          return [
            l.i,
            xs.map((x, q) => {
              const k = list[q % list.length];
              return { x, width: k.pw, palletLength: k.palA, total: k.h };
            }),
          ];
        }),
      );
      return structuredClone({ config: S, derived: { ...derivedModel(), positions } });
    } finally {
      S = shownS;
      D = shownD;
      SKUS = shownSkus;
    }
  }
  function setField(key, value) {
    if (!key) return;
    if (key === "levelOrg1") {
      setLevelOrg(1, value === true);
      return;
    }
    S[key] = value;
    update();
  }
  function setCustomValue(key, value) {
    if (!["braceSecCustom", "profileCustom", "anchorCustom"].includes(key)) return;
    S[key] = structuredClone(value || {});
    update();
  }
  function setLevelOpen(i, value) {
    if (!Number.isInteger(i) || i < 0 || i > S.levels) return;
    S.levelOpen[i] = value == null || +value <= 0 ? null : Math.max(12, +value);
    update();
  }
  function setLevelDeck(i, value) {
    if (!Number.isInteger(i) || i < 0) return;
    S.levelDeck[i] = value;
    update();
  }
  function setLevelOrg(i, value) {
    if (!Number.isInteger(i) || i < 0) return;
    S.levelOrg[i] = !!value;
    update();
  }
  /** A product chosen on a level goes to every level that had the same one (levels set apart keep theirs). */
  function spreadSkus(i, value) {
    const before = JSON.stringify(S.levelSkus[i] ?? null);
    for (let j = 0; j <= S.levels; j++)
      if (j === i || JSON.stringify(S.levelSkus[j] ?? null) === before)
        S.levelSkus[j] = Array.isArray(value) ? [...value] : value;
  }
  function setLevelSku(i, skuId) {
    if (!Number.isInteger(i) || i < 0 || i > S.levels) return;
    const id = String(skuId || "");
    if (id && !SKUS.some((k) => k.id === id)) return;
    if (id) {
      spreadSkus(i, id);
      if (!S.skuIds.includes(id)) S.skuIds.push(id);
    } else delete S.levelSkus[i];
    update();
  }
  function setLevelSkuPositions(i, ids) {
    if (!Number.isInteger(i) || i < 0 || i > S.levels) return;
    const valid = (Array.isArray(ids) ? ids : []).filter((id) =>
      SKUS.some((k) => k.id === id),
    );
    spreadSkus(i, valid.length ? valid : SKUS[0]?.id || "");
    valid.forEach((id) => {
      if (!S.skuIds.includes(id)) S.skuIds.push(id);
    });
    update();
  }
  function toggleSku(id) {
    S.skuIds = S.skuIds.includes(id)
      ? S.skuIds.filter((x) => x !== id)
      : [...S.skuIds, id];
    // The products go to the levels in turn: level 1 gets the first, level 2 the second, and so on, starting
    // again with the first when there are more levels than products. The floor takes its place in the turn
    // when it holds pallets.
    if (S.skuIds.length) {
      let k = 0;
      for (let i = 0; i <= S.levels; i++) {
        if (i === 0 && !S.floorLoad) {
          S.levelSkus[0] = S.skuIds[0];
          continue;
        }
        S.levelSkus[i] = S.skuIds[k % S.skuIds.length];
        k++;
      }
    }
    update();
  }
  function addCustomSku(sku) {
    const asked = String(sku?.id || "SKU-" + (SKUS.length + 1));
    let id = asked;
    for (let n = 2; SKUS.some((q) => q.id === id); n++) id = `${asked}-${n}`;
    const k = {
      id,
      name: sku?.name || "Custom SKU",
      l: +sku?.l,
      w: +sku?.w,
      h: +sku?.h,
      wt: +sku?.wt,
    };
    if (!(k.l > 0 && k.w > 0 && k.h > 0 && k.wt > 0)) return;
    SKUS.push(k);
    S.customSkus = [...(S.customSkus || []), { ...k }];
    toggleSku(k.id); // selected, and given its turn on the levels
  }
  /** Only the SKUs added by hand or imported can be removed here; the others belong to the SKU Wizard. */
  function removeCustomSku(id) {
    if (!(S.customSkus || []).some((k) => k.id === id)) return;
    S.customSkus = S.customSkus.filter((k) => k.id !== id);
    SKUS = SKUS.filter((k) => k.id !== id);
    S.skuIds = S.skuIds.filter((i) => i !== id);
    update();
  }
  function toggleTunnel(i) {
    if (!Number.isInteger(i) || i < 0 || i >= S.bays) return;
    S.tunnelBays = S.tunnelBays.includes(i)
      ? S.tunnelBays.filter((x) => x !== i)
      : [...S.tunnelBays, i];
    update();
  }
  function setTunnelRemove(v) {
    S.tunnelRemove = v === "all" ? "all" : String(Math.max(1, Math.round(+v || 1)));
    update();
  }
  function reset() {
    S = structuredClone(DEF);
    update();
    view("iso");
  }
  let first3D = true;
  // Undo and redo: the states of the configuration the user went through since it was opened.
  const past = [],
    future = [];
  let known = null,
    recording = true;
  function remember() {
    const now = JSON.stringify(S);
    if (!recording) {
      known = now;
      return;
    }
    if (known !== null && now !== known) {
      past.push(known);
      if (past.length > 60) past.shift();
      future.length = 0;
    }
    known = now;
  }
  function restore(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(S));
    S = JSON.parse(from.pop());
    recording = false;
    keepView = true;
    update();
    recording = true;
  }
  const undo = () => restore(past, future);
  const redo = () => restore(future, past);
  /** A configuration or a list of products that comes from outside is where the history starts. The project giving
   *  back what is already on screen, once it is saved, changes nothing: the history is kept. */
  const sorted = (text) =>
    text &&
    JSON.stringify(JSON.parse(text), (_, v) =>
      v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v,
    );
  function startHistory(apply) {
    const before = sorted(known);
    recording = false;
    apply();
    recording = true;
    if (sorted(known) !== before) past.length = future.length = 0;
  }
  function update() {
    if (disposed) return;
    normalize();
    remember();
    D = derive();
    buildBOM();
    CHECKS = buildChecks();
    SUMMARY = computeSummary();
    schedule3D();
    if (first3D) {
      first3D = false;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!disposed) view("iso");
        }),
      );
    }
    notify();
  }

  const api: ConfiguratorEngine = {
    getSnapshot: () => snapshot(),
    subscribe: (fn) => {
      listeners.push(fn);
      return () => {
        const ix = listeners.indexOf(fn);
        if (ix >= 0) listeners.splice(ix, 1);
      };
    },
    setConfig: (c) => startHistory(() => setConfig(c)),
    setField,
    setCustomValue,
    setLevelOpen,
    setLevelDeck,
    setLevelOrg,
    setLevelSku,
    setLevelSkuPositions,
    toggleSku,
    addCustomSku,
    removeCustomSku,
    setSkus: (list) => startHistory(() => setSkus(list)),
    undo,
    redo,
    select: selectPart,
    pickAt: (clientX, clientY) => {
      const part = V.measure ? null : partUnder({ clientX, clientY })?.part;
      return part ? { type: part.type, level: part.level, pos: part.pos } : null;
    },
    moveLevel,
    setLevelTop,
    insertLevel,
    deleteLevel,
    setLoadSku,
    removeFloorLoads,
    setFrameHeight,
    toggleTunnel,
    setTunnelRemove,
    reset,
    setTheme,
    view,
    setVisibility,
    setMeasure,
    setSnap,
    clearMeasure,
    removeMeasure,
    getExport,
    describeConfig,
    exportGLB,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (pending) cancelAnimationFrame(pending);
      if (loopRAF) cancelAnimationFrame(loopRAF);
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKeyUp);
      cv.removeEventListener("pointerleave", onPointerLeave);
      cv.removeEventListener("pointerdown", onEditDown, true);
      cv.removeEventListener("pointermove", onEditMove);
      cv.removeEventListener("pointerup", onEditUp);
      cv.removeEventListener("pointercancel", onEditUp);
      cv.removeEventListener("pointerleave", onEditLeave);
      clearLabels(cursorLabels);
      cv.removeEventListener("pointerdown", onPointerDown);
      cv.removeEventListener("pointermove", onPointerMove);
      cv.removeEventListener("pointerup", onPointerUp);
      resizeObserver.disconnect();
      clearLabels(autoLabels);
      clearLabels(measLabels);
      clearLabels(liveLabels);
      listeners.length = 0;
      controls.dispose();
      const geos = new Set(),
        mats = new Set();
      scene.traverse((o) => {
        if (o.geometry) geos.add(o.geometry);
        if (o.material)
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) =>
            mats.add(m),
          );
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
  window.SystemConfigurator = {
    getConfig: () => structuredClone(S),
    setConfig,
    getDerived: derivedModel,
    getBOM: () => BOMROWS.map((r) => ({ ...r })),
    getExport,
    setSkus,
    onChange: (f) => {
      listeners.push(f);
      return () => {
        const ix = listeners.indexOf(f);
        if (ix >= 0) listeners.splice(ix, 1);
      };
    },
    view,
    exportGLB,
  };

  normalize();
  D = derive();
  update();
  loop();
  return api;
}
