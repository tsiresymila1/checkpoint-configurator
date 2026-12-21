// @ts-nocheck
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { chepWoodPalletParts, chepPlasticPalletParts, palletBoards, palletStyleOf } from "../../pallet-load.ts";
import { packagingTexture } from "../../packaging-textures.ts";
import { PALETTE } from "./palette.ts";
import { createBagGeometry, createToteGeometry } from "../../pallet-geometry.ts";

import { addLevel, moveBeam, removeLevel } from "./level-edit.ts";
import { toDXF } from "./cad-export.ts";
import { toSTEP } from "./step-export.ts";
import { connectorSpec, POST_HOLES } from "./domain/connector.ts";
import { ENNAT_H, ORG_COLORS } from "./domain/catalog.ts";
import { chosen } from "./domain/compatibility.ts";
import { DEF, addSavedSkus, followRenamed, migrate, normalize } from "./domain/config.ts";
import { derivedModel } from "./domain/derived-model.ts";
import { bomForRun, evaluateNormalized } from "./domain/evaluate.ts";
import { braceLayout, derive, organizerRows, plateDims } from "./domain/geometry.ts";
import { describeFields } from "./domain/parameters.ts";
import { AXES, LEVEL_COLOR, REACH, SNAP_NAME, alignAlong, axisOf, inferAxis, isLevel, levelWith, memberLines, offSegment, onAxis, onSegment, rankSnaps } from "./measure-snap.ts";

export type FieldDescriptor = {
  listOnly?: boolean;
  key?: string;
  type: "seg" | "select" | "range" | "info" | "skus" | "levels" | "tunnels" | "custom";
  label: string;
  /** [value, label, why it cannot be chosen] */
  options?: Array<[string | number | boolean, string, string?]>;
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
export type GroupDescriptor = { title: string; owner: "design" | "engineering"; fields: FieldDescriptor[] };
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
  visibility: { loads: boolean; dims: boolean; tags: boolean; row: boolean };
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
  /** The building the rack stands in: it is not part of the configuration. */
  setSite(site: { clearHeightIn?: number }): void;
  toggleTunnel(i: number): void;
  setTunnelRemove(v: string): void;
  reset(): void;
  setTheme(t: "light" | "dark"): void;
  view(v: "iso" | "front" | "side" | "top" | "fit"): void;
  setVisibility(k: "loads" | "dims" | "tags" | "row", on: boolean): void;
  setMeasure(on: boolean): void;
  setSnap(on: boolean): void;
  clearMeasure(): void;
  removeMeasure(i: number): void;
  getExport(): any;
  /** The configuration and its derived model for a saved configuration, without showing it. */
  describeConfig(c: any): { config: any; derived: any };
  bomOf(config: any, bays?: number): any[];
  exportGLB(onError?: () => void): void;
  exportDXF(): void;
  exportSTEP(): void;
  /** A whole configuration proposed to the user: one step back undoes it. */
  applyProposal(config: any): void;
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

  /* =====================================================================
   STATE
   ===================================================================== */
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
    row: true, // the faded bays next to this one
    snap: true,
    measure: false,
    help: "<b>Measure</b> – click the first point. The marker says what is caught.",
  };
  let D = null;
  let BOMROWS = [];
  let CHECKS = [];
  let SUMMARY = { positions: 0, bayLoad: 0, stat: "" };
  let disposed = false;
  let SITE = {}; // what the project says of the building

  /** The model, the bill of materials, the checks and the totals of what is shown (see domain/evaluate.ts). */
  function compute() {
    ({ D, bom: BOMROWS, checks: CHECKS, summary: SUMMARY } = evaluateNormalized(S, SKUS, SITE));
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
      derived: derivedModel(S, D),
      bom: BOMROWS.map((r) => ({ ...r })),
      checks: CHECKS.map((c) => ({ ...c })),
      groups: describeFields(S, D),
      summary: { ...SUMMARY },
      measure: {
        active: V.measure,
        snap: V.snap,
        help: V.help,
        list: measureList(),
      },
      visibility: { loads: V.loads, dims: V.dims, tags: V.tags, row: V.row },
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
    measG = new THREE.Group(),
    neighbours = new THREE.Group(); // the rest of the row, only shown: not framed, measured or exported
  scene.add(env, content, neighbours, measG);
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
  const faded = (color) => mat(color, { transparent: true, opacity: 0.42, depthWrite: false }),
    NEXT = { post: faded(COL.post), beam: faded(COL.beam) };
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
  // Where the two columns of holes stand across a post face, in a picture 64 wide. The connector takes the same place.
  const HOLE_COLUMNS = { teardrop: [14, 50], redirack: [13.5, 50.5], bolted: [13, 51] };
  const columnOf = (type) => (32 - (HOLE_COLUMNS[type] ?? HOLE_COLUMNS.bolted)[0]) / 64; // from the middle of the post
  function slotMat(type) {
    if (SLOTTEX[type]) return SLOTTEX[type];
    const t = tex((g, w, h) => {
      g.fillStyle = "#07162f";
      const rr = (x, y, ww, hh, r) => {
        g.beginPath();
        g.roundRect(x, y, ww, hh, r);
        g.fill();
      };
      // The picture covers one pitch of a face about 3" wide: two columns of holes, either side of the middle.
      if (type === "teardrop") {
        for (const cx of HOLE_COLUMNS.teardrop) {
          g.beginPath();
          g.arc(cx, 22, 7, 0, 7);
          g.fill();
          rr(cx - 4, 24, 8, 22, 4);
        }
      } else if (type === "redirack") {
        for (const cx of HOLE_COLUMNS.redirack) rr(cx - 6.5, 20, 13, 23, 3);
        // the groove down the middle of the post
        g.fillStyle = "rgba(0,0,0,0.22)";
        g.fillRect(23, 0, 18, h);
      } else {
        for (const cx of HOLE_COLUMNS.bolted) {
          g.beginPath();
          g.ellipse(cx, 32, 6, 6, 0, 0, 7);
          g.fill();
        }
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
  // a flat window wider at the top than at the bottom, facing along z
  const TRAP = (top, bottom, h) =>
    geo(`t${top}|${bottom}|${h}`, () => {
      const g = new THREE.BoxGeometry(top, h, 0.06);
      const at = g.attributes.position;
      for (let i = 0; i < at.count; i++) if (at.getY(i) < 0) at.setX(i, (at.getX(i) * bottom) / top);
      return g;
    });
  // `shift` slides the repeated picture so that its holes sit at the right heights.
  const PLN = (w, h, pitch, shift = 0) =>
    geo(`p${w}|${h}|${pitch}|${shift}`, () => {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(
          i,
          uv.getX(i),
          uv.getY(i) * (h / pitch) + shift,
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

  function postObj(g, mt, x, z, H, y0, ghost, slotType, side) {
    const channel = S.postType === "struct" && D.sx > 2 * 0.3,
      yc = y0 + (H - y0) / 2;
    if (channel) {
      // A structural post is a C channel: its web faces the aisle, its flanges turn in towards the other post.
      const t = Math.max(0.25, D.postThickness);
      M(g, BOX(D.sx, H - y0, t), mt.post, x, yc, z + side * (D.sz / 2 - t / 2));
      for (const e of [-1, 1]) M(g, BOX(t, H - y0, D.sz), mt.post, x + e * (D.sx / 2 - t / 2), yc, z);
    } else M(g, BOX(D.sx, H - y0, D.sz), mt.post, x, yc, z);
    if (ghost) return;
    const sm = slotMat(slotType),
      h = H - y0 - 4,
      pitch = POST_HOLES[slotType] ?? D.pitch,
      // The height (from the floor, modulo the pitch) where the hooks, rivets or bolts of a connector fall.
      at = slotType === "redirack" ? 1.1 : 0.25,
      shift = 0.5 - (((at - y0 - 2) / pitch) % 1);
    const faces = [
      [D.sx / 2 + 0.02, 0, Math.PI / 2, D.sz],
      [-D.sx / 2 - 0.02, 0, -Math.PI / 2, D.sz],
      [0, D.sz / 2 + 0.02, 0, D.sx],
      [0, -D.sz / 2 - 0.02, Math.PI, D.sx],
    ];
    // The holes repeat at the pitch of the connection system; a channel is punched on its web only.
    // The side faces carry the bracing: the connection holes are on the face that looks at the aisle.
    for (const [dx, dz, ry, w] of faces.slice(side > 0 ? 2 : 3, side > 0 ? 3 : 4)) {
      M(g, PLN(w, h, pitch, +shift.toFixed(4)), sm, x + dx, y0 + 2 + h / 2, z + dz, {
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
    const pd = plateDims(S, D);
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
        postObj(g, mt, x, z, Hi, y0, ghost, S.slot, s);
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
            // The connector that fixes the beam to the frame: one leg against the inner face of the post, the other round
            // the corner on its slotted face, narrower than the post so that the outer column of holes stays visible.
            const xe = cx + e * (D.clearOpen / 2);
            const br = connectorSpec(S.slot, D.beamH, S.safety, L.top);
            const plateH = br.height;
            const plateTop = L.top + br.over;
            const plateY = plateTop - plateH / 2;
            const zB = z + s * (sz / 2 + 0.175);
            const cw = sx * 0.6;
            M(g, BOX(0.35, plateH, sz), mt.beam, xe - e * 0.18, plateY, z, { ns: 1 });
            M(g, BOX(cw, plateH, 0.35), mt.beam, xe + e * (cw / 2), plateY, zB, { ns: 1 });
            M(g, BOX(0.35, plateH, 0.35), mt.beam, xe - e * 0.005, plateY, zB, { ns: 1 });
            M(g, BOX(0.14, plateH, 0.2), mt.beam, xe + e * (cw - 0.07), plateY, zB + s * 0.24, { ns: 1 });
            if (!ghost) {
              // hooks, rivets and bolts sit on the column of holes of the post that is nearest the beam
              const xh = xe + e * sx * (0.5 - columnOf(S.slot));
              const zh = z + s * (sz / 2 + 0.35);
              const along = { rx: Math.PI / 2, ns: 1 };
              for (const mark of br.marks) {
                const yh = plateTop - mark.y;
                const disc = (mat, r, depth, out, sides = 14) => M(g, CYL(r, depth, sides), mat, xh, yh, zh + s * out, along);
                if (mark.type === "tab") {
                  // a punched hook: the window, wider at the top, with the tongue bent out under it
                  M(g, TRAP(0.62, 0.42, 0.85), mt.guardDark, xh, yh, zh + s * 0.01, { ns: 1 });
                  M(g, BOX(0.42, 0.16, 0.18), mt.beam, xh, yh - 0.36, zh + s * 0.08, { ns: 1 });
                } else if (mark.type === "hole") disc(mt.guardDark, 0.25, 0.05, 0.01);
                else if (mark.type === "slot") M(g, BOX(0.24, 0.6, 0.05), mt.guardDark, xh, yh, zh + s * 0.01, { ns: 1 });
                else if (mark.type === "rivet") {
                  disc(mt.hw, 0.45, 0.14, 0.05);
                  disc(mt.hw, 0.22, 0.14, 0.17);
                } else if (mark.type === "bolt") {
                  disc(mt.hw, 0.55, 0.1, 0.05);
                  disc(mt.hw, 0.4, 0.4, 0.28, 6);
                } else if (mark.type === "pin") {
                  disc(mt.hw, 0.14, 1.2, 0.4, 6);
                  disc(mt.hw, 0.34, 0.14, 1.0, 12);
                } else if (mark.type === "hdlock") {
                  // a pin through the hole, held by a flat retainer that hangs under its head
                  disc(mt.hw, 0.22, 0.4, 0.2, 12);
                  M(g, BOX(0.24, 1.1, 0.08), mt.hw, xh, yh - 0.55, zh + s * 0.42, { ns: 1 });
                } else {
                  // the safety bolt and its nut
                  disc(mt.hw, 0.36, 0.4, 0.2, 6);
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
                S.barStyle === "instep" ? L.top - 0.5 : L.top + 0.5,
                0,
              );
          }
          if (S.barStyle === "bolted")
            for (let p = 0; p < D.n; p++)
              for (const e of [-1, 1])
                for (const s of [-1, 1]) M(g, CYL(0.4, 0.3, 6), mt.anchor, x0 + px[p] + e * ss[p % ss.length].pw * 0.33, L.top + 1.1, s * bz, { ns: 1 });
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
        const rows = organizerRows(S, D);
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
  /** A faded bay where the row goes on: both sides of a middle bay, one side of an end bay. */
  function buildNeighbours() {
    if (!V.row) return;
    GHOST = true;
    TAG = null;
    const pitch = D.beamLen + D.sx,
      edge = (S.bays / 2) * pitch,
      zc = D.b2b ? [-(D.Dp + D.flue) / 2, (D.Dp + D.flue) / 2] : [0],
      sides = S.bayType === "left" ? [1] : S.bayType === "right" ? [-1] : [-1, 1];
    for (const e of sides)
      for (const z of zc)
        for (const s of [-1, 1]) {
          const zs = z + (s * (D.Dp - D.sz)) / 2;
          M(neighbours, BOX(D.sx, D.Hmid, D.sz), NEXT.post, e * (edge + pitch), D.Hmid / 2, zs);
          for (let k = 1; k <= D.B; k++)
            M(neighbours, BOX(D.beamLen, D.beamH, D.beamW), NEXT.beam, e * (edge + pitch / 2), D.lv[k].top - D.beamH / 2, zs);
        }
    GHOST = false;
  }
  function build() {
    content.clear();
    neighbours.clear();
    GC.forEach((x) => x.dispose());
    GC.clear();
    clearLabels(autoLabels);
    autoLines.clear();
    const sol = buildAssembly(false);
    content.add(sol.g);
    buildNeighbours();
    if (D.tie) {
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
          D.width + (D.tie ? S.aisle + D.width : 0),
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
      // one height for the bay, or one for each frame when the row-end frame is taller
      const [hl, hr] = D.frameHeights;
      dim(
        [-L2 - D.sx / 2 - 16, 0, zf],
        [-L2 - D.sx / 2 - 16, hl, zf],
        `Height ${hl}"`,
      );
      if (hr !== hl)
        dim([L2 + D.sx / 2 + 16, 0, zf], [L2 + D.sx / 2 + 16, hr, zf], `Height ${hr}"`);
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
        if (S.bayType !== "middle")
          addLabel(autoLabels, new THREE.Vector3((S.bayType === "left" ? -1 : 1) * (S.bays / 2) * pitch, 0.5, z), "Row end", "tag");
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
  // With `apart`, a label that would cover an earlier one is moved just above it.
  function placeLabels(store, apart) {
    const r = vp.getBoundingClientRect(),
      taken = [];
    for (const o of store) {
      tmp.copy(o.pos).project(camera);
      const vis =
        tmp.z < 1 &&
        tmp.z > -1 &&
        Math.abs(tmp.x) < 1.1 &&
        Math.abs(tmp.y) < 1.1;
      o.el.style.display = vis ? "" : "none";
      if (!vis) continue;
      const x = (tmp.x * 0.5 + 0.5) * r.width;
      let y = (-tmp.y * 0.5 + 0.5) * r.height;
      if (apart) {
        const w = (o.w ||= o.el.offsetWidth),
          h = (o.h ||= o.el.offsetHeight);
        let hit;
        while (
          (hit = taken.find(
            (t) => Math.abs(t.x - x) < (t.w + w) / 2 && Math.abs(t.y - y) < (t.h + h) / 2,
          ))
        )
          y = hit.y - (hit.h + h) / 2 - 2;
        taken.push({ x, y, w, h });
      }
      o.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    }
  }
  let loopRAF = 0;
  function loop() {
    if (disposed) return;
    controls.update();
    renderer.render(scene, camera);
    placeLabels(autoLabels, true);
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
    const step = frame ? STEP : D.pitch;
    const wanted = Math.round((on.y - grab.point.y) / step) * step;
    let next, delta;
    if (frame) {
      // never lower than what holds the top beam
      const lowest = Math.ceil(D.lv[D.B].top / STEP) * STEP;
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
      const key = hit && `${hit.object.uuid}:${hit.instanceId ?? ""}`;
      if (hit && !hit.object.userData.floor && !shapes.has(key)) shapes.set(key, hit); // the one under the pointer first
    }
    const list = [];
    const off = (s) => Math.hypot(s[0] - cursor[0], s[1] - cursor[1]);
    const take = (a, b, kind, name) => {
      const sa = screenOf(a, rect),
        sb = screenOf(b, rect);
      if (!sa || !sb || offSegment(cursor, sa, sb) > REACH.endpoint) return;
      list.push({ kind: "endpoint", point: a, off: off(sa) }, { kind: "endpoint", point: b, off: off(sb) });
      const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      const sm = screenOf(middle, rect);
      if (sm) list.push({ kind: "midpoint", point: middle, off: off(sm) });
      const near = onSegment(ro, rd, a, b),
        sn = screenOf(near, rect);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (sn && length) list.push({ kind, name, point: near, off: off(sn), slide: [0, 1, 2].map((i) => (b[i] - a[i]) / length) });
    };
    for (const { object, instanceId, face } of shapes.values()) {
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
        take(a, b, "edge");
      }
      // A long part also has a centre line, and its sides have a name.
      if (!face) continue;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      const box = object.geometry.boundingBox,
        size = box.getSize(new THREE.Vector3()).toArray(),
        columns = [0, 1, 2].map((i) => new THREE.Vector3().setFromMatrixColumn(matrix, i));
      for (const line of memberLines(
        box.getCenter(new THREE.Vector3()).applyMatrix4(matrix).toArray(),
        columns.map((c) => c.clone().normalize().toArray()),
        columns.map((c, i) => (size[i] * c.length()) / 2),
        face.normal.clone().transformDirection(matrix).toArray(),
      ))
        take(line.a, line.b, line.where === "center" ? "center" : "edge", line.name);
    }
    list.sort((a, b) => !!b.name - !!a.name);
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
    // A point free to move (along a line, or anywhere on a face) is drawn to straight or level with the first one.
    const aligned = (point, slide) => {
      if (!from || !V.snap || !slide) return point;
      const to = alignAlong(point, from, slide),
        a = screenOf(point, rect),
        b = screenOf(to, rect);
      return a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) <= REACH.axis ? to : point;
    };
    if (snap) {
      const point = aligned(snap.point, snap.slide);
      return { p: v3(point), kind: snap.kind, name: snap.name, axis: from ? axisOf(from, point) : -1 };
    }
    if (!under) return null;
    const point = aligned(under.point.toArray(), [0, 1, 0]);
    return { p: v3(point), kind: "face", axis: from ? axisOf(from, point) : -1 };
  }
  /** Green when level; else the colour of the axis it is on. */
  function toneOf(a, b, axis) {
    return isLevel(a.toArray(), b.toArray()) ? LEVEL_COLOR : axis >= 0 ? AXES[axis].color : MCOL;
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
    const level = !!first && isLevel(first.toArray(), h.p.toArray());
    if (level) mark.el.style.background = LEVEL_COLOR;
    else if (axis && h.kind === "axis") mark.el.style.background = axis.color;
    let name =
      h.kind === "axis"
        ? `${h.locked ? "Locked on" : "On"} ${axis.name.toLowerCase()} axis${h.reference ? ` · level with ${SNAP_NAME[h.reference].toLowerCase()}` : ""}`
        : `${h.name ?? SNAP_NAME[h.kind]}${axis ? ` · on ${axis.name.toLowerCase()} axis` : ""}`;
    if (level) name += " · level (horizontal)";
    const tip = addLabel(cursorLabels, h.p, "", "snaptip");
    tip.el.className = "snaptip";
    const title = document.createElement("b");
    title.textContent = name;
    if (level || axis) title.style.color = level ? LEVEL_COLOR : axis.color;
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
    const level = isLevel(first.toArray(), p.toArray());
    live = addDim(measG, liveLabels, first, p, toneOf(first, p, axis), level ? "meas level" : "meas", txtOf(first, p));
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
  function ftin(v) {
    const f = Math.floor(v / 12),
      i = v - f * 12;
    return `${f}' ${i.toFixed(1)}"`;
  }
  function txtOf(a, b) {
    const d = a.distanceTo(b);
    return `${d.toFixed(2)}"  (${ftin(d)})`;
  }
  function addMeasure(a, b) {
    const axis = axisOf(a.toArray(), b.toArray());
    const level = isLevel(a.toArray(), b.toArray());
    const m = addDim(measG, measLabels, a, b, toneOf(a, b, axis), level ? "meas level" : "meas", txtOf(a, b));
    if (!level && axis >= 0) m.lab.el.style.borderColor = AXES[axis].color;
    m.a = a.clone();
    m.b = b.clone();
    m.text = `<b>${txtOf(a, b)}</b><small>${level ? "Level (horizontal) · " : ""}${axis >= 0 ? `On ${AXES[axis].name.toLowerCase()} axis` : deltaText(a, b)}</small>`;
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
        return moveLevel(selected.level, e.key === "ArrowUp" ? D.pitch : -D.pitch);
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
    if (k !== "loads" && k !== "dims" && k !== "tags" && k !== "row") return;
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
      derived: derivedModel(S, D),
      bom: BOMROWS.map((r) => ({ ...r })),
    };
  }
  function exportSTEP() {
    dl(new Blob([toSTEP(content)], { type: "application/step" }), "selective-rack.step");
  }
  function exportDXF() {
    dl(new Blob([toDXF(content)], { type: "application/dxf" }), "selective-rack.dxf");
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
    addSavedSkus(S, SKUS);
    followRenamed(S, SKUS);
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
    S = migrate(c);
    update();
  }
  /** The bill of materials of a run of a saved configuration, without touching the one on screen. */
  function bomOf(c, bays = 1) {
    return bomForRun(c, SKUS, bays);
  }
  function describeConfig(c) {
    const shownS = S,
      shownD = D,
      shownSkus = SKUS;
    SKUS = [...SKUS];
    try {
      S = migrate(c);
      normalize(S, SKUS);
      D = derive(S, SKUS);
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
      return structuredClone({ config: S, derived: { ...derivedModel(S, D), positions } });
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
    chosen(S, key, value, D);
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
    normalize(S, SKUS);
    remember();
    compute();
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
    setSite: (site) => {
      SITE = { ...site };
      compute();
      notify();
    },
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
    bomOf,
    exportDXF,
    exportSTEP,
    applyProposal: (config) => {
      remember();
      edit(() => (S = migrate(config)));
    },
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
    getDerived: () => derivedModel(S, D),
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

  normalize(S, SKUS);
  D = derive(S, SKUS);
  update();
  loop();
  return api;
}
