import type { Cond } from "./engine.ts";

/** The questions of the guided search: what a visitor says about their operation. They are the same as the
 *  parameters of the client's Storage Solution Qualifier (docs/qualifier). The rules of each template are written
 *  on the `id` of these questions (and on the figures derived from them, see `derive` in engine.ts). */
export type Option = [value: string | number, label: string];
export type Criterion = {
  id: string;
  group: string;
  label: string;
  type: "select" | "toggle" | "num";
  def: string | number | boolean;
  options?: Option[];
  unit?: string;
  /** The unit a visitor sees and types (the answer itself stays in `unit`, the one the rules work in): feet for what is
   *  large, inches for what is small. */
  shown?: "ft" | "in";
  /** [min, max, "lin" | "pow"]: the slider of a number ("pow" gives more room to the small values). */
  range?: [number, number, "lin" | "pow"];
  step?: number;
  /** The one figure shown big at the top of its group. */
  hero?: boolean;
  /** The question is asked only when this is true of the answers so far. */
  show?: Cond;
  /** What the answer decides, in plain words. */
  drives: string;
};

export const CRITERIA: Criterion[] = [
  { group: "Business profile", id: "ind", label: "Industry / operation", type: "select", def: "3pl",
    options: [["3pl", "3PL / contract logistics"], ["retail", "Retail / wholesale distribution"], ["ecom", "E-commerce / D2C"], ["food", "Food & beverage"], ["mfg", "Manufacturing / spare parts"], ["pharma", "Pharma / healthcare"]],
    drives: "3PL & e-com favour flexible, scalable, relocatable systems. Pharma favours secure, controlled-access storage." },
  { group: "Business profile", id: "horizon", label: "Commitment horizon (client contract / lease)", type: "select", def: 1,
    options: [[0, "Short (< 3 yrs)"], [1, "Medium (3–7 yrs)"], [2, "Long (> 7 yrs)"]],
    drives: "Short horizons penalise fixed, long-payback automation (cranes, fixed shuttles); long horizons reward it." },
  { group: "Business profile", id: "shifts", label: "Operating shifts per day", type: "select", def: 2,
    options: [[1, "1 shift"], [2, "2 shifts"], [3, "3 shifts / 24-7"]],
    drives: "More operating hours = faster payback on automation." },

  { group: "Unit loads handled", id: "hPallet", label: "Pallets (reserve storage, full-pallet in/out)", type: "toggle", def: true,
    drives: "Activates the PALLET STORAGE layer." },
  { group: "Unit loads handled", id: "hCase", label: "Cases / cartons (case picking)", type: "toggle", def: true,
    drives: "Activates the CASE / TOTE PICKING layer." },
  { group: "Unit loads handled", id: "hTote", label: "Totes / bins already in use", type: "toggle", def: false,
    drives: "Activates the CASE / TOTE layer and boosts tote-based AS/RS." },
  { group: "Unit loads handled", id: "hEach", label: "Unit (single pieces, unit picking)", type: "toggle", def: false,
    drives: "Activates the EACH PICKING layer." },

  { group: "Pallet storage", id: "pPos", label: "Pallet capacity (today)", type: "num", def: 4000, unit: "positions", hero: true, range: [100, 60000, "pow"], step: 10,
    show: { field: "hPallet" }, drives: "Storage footprint; minimum scale for AS/RS (≈1,500–2,000 positions)." },
  { group: "Pallet storage", id: "pSkus", label: "Active pallet SKUs", type: "num", def: 800, unit: "SKUs", range: [1, 20000, "pow"],
    show: { field: "hPallet" }, drives: "Positions ÷ SKUs = PALLETS PER SKU — the main density-vs-selectivity driver." },
  { group: "Throughput targets", id: "pIn", label: "Pallets in", type: "num", def: 40, unit: "/ hour", range: [0, 500, "lin"],
    show: { field: "hPallet" }, drives: "Inbound + outbound = peak pallet moves → truck / crane / vehicle count." },
  { group: "Throughput targets", id: "pOut", label: "Pallets out (incl. replen.)", type: "num", def: 45, unit: "/ hour", range: [0, 500, "lin"],
    show: { field: "hPallet" }, drives: "Inbound + outbound = peak pallet moves → truck / crane / vehicle count." },
  { group: "Pallet storage", id: "pWeight", label: "Max pallet weight", type: "num", def: 1000, unit: "kg", range: [200, 2000, "lin"], step: 50,
    show: { field: "hPallet" }, drives: "Above 1,200 kg penalises push-back and pallet flow." },
  { group: "Pallet storage", id: "pHeight", label: "Pallet load height", type: "num", def: 1.5, unit: "m", shown: "in", range: [0.8, 2.5, "lin"], step: 0.1,
    show: { field: "hPallet" }, drives: "Storage levels per metre of clear height → footprint." },
  { group: "Pallet storage", id: "fifo", label: "Stock rotation requirement", type: "select", def: 0,
    options: [[0, "None / not critical"], [1, "FIFO preferred"], [2, "Strict FIFO (lot / expiry)"]],
    show: { field: "hPallet" }, drives: "Strict FIFO excludes push-back, penalises drive-in & double-deep, boosts pallet flow & shuttles." },

  { group: "Case / tote picking", id: "cSkus", label: "Case / tote pick SKUs", type: "num", def: 1500, unit: "SKUs", range: [10, 20000, "pow"],
    show: { any: [{ field: "hCase" }, { field: "hTote" }] }, drives: "Number of pick faces → walk distance, rack length, pick-from-pallet viability." },
  { group: "Case / tote picking", id: "cLines", label: "Case / tote lines (peak)", type: "num", def: 300, unit: "lines/h", range: [0, 5000, "pow"],
    show: { any: [{ field: "hCase" }, { field: "hTote" }] }, drives: "Main driver from manual picking → pick module → shuttle / mini-load." },

  { group: "Each picking", id: "eSkus", label: "Each-pick SKUs", type: "num", def: 5000, unit: "SKUs", range: [10, 100000, "pow"],
    show: { field: "hEach" }, drives: "High SKU counts favour dense small-parts storage (cube, VLM, shuttle)." },
  { group: "Each picking", id: "eLines", label: "Each lines (peak)", type: "num", def: 400, unit: "lines/h", range: [0, 10000, "pow"],
    show: { field: "hEach" }, drives: "Main driver from shelving → VLM / carousel → goods-to-person." },
  { group: "Each picking", id: "itemSize", label: "Typical item size", type: "select", def: 1,
    options: [[0, "Small (fits a bin)"], [1, "Medium (fits a tote)"], [2, "Large / bulky (no tote)"]],
    show: { field: "hEach" }, drives: "Large items exclude VLM, cube storage and tote shuttles." },

  { group: "Building & environment", id: "H", label: "Clear height", type: "num", def: 10.5, unit: "m", shown: "ft", range: [4, 45, "lin"], step: 0.5,
    drives: "Gates VNA (≥ 26 ft) and crane AS/RS (≥ 39 ft); sets storage levels and footprint." },
  { group: "Building & environment", id: "floor", label: "Floor space availability", type: "select", def: 1,
    options: [[0, "Ample"], [1, "Limited"], [2, "Very tight — must densify"]],
    drives: "Tighter floor rewards dense systems (drive-in, shuttle, mobile, VLM, cube)." },
  { group: "Building & environment", id: "temp", label: "Temperature", type: "select", def: "ambient",
    options: [["ambient", "Ambient"], ["chilled", "Chilled (0–8 °C)"], ["frozen", "Frozen (below −18 °C)"]],
    drives: "Cold space is expensive per m³ and hard on people → density & automation gain points." },
  { group: "Building & environment", id: "newBuild", label: "Building", type: "select", def: 0,
    options: [[0, "Existing building"], [1, "New build / greenfield"]],
    drives: "Existing slabs penalise VNA (flatness) and mobile racking (rails)." },

  { group: "Demand & strategy", id: "velo", label: "SKU velocity profile", type: "select", def: 1,
    options: [[0, "Flat — SKUs move similarly"], [1, "Pareto — ~20% SKUs = 80% lines"], [2, "Strong skew — few SKUs dominate"]],
    drives: "Skewed profiles favour flow-rack forward picking backed by dense reserve." },
  { group: "Demand & strategy", id: "growth", label: "Growth to design for", type: "num", def: 20, unit: "% / 5 yrs", range: [0, 200, "lin"], step: 5,
    drives: "Applied to positions and all peak rates before scoring & sizing." },
  { group: "Demand & strategy", id: "labor", label: "Labour market", type: "select", def: 1,
    options: [[0, "Available / affordable"], [1, "Tight"], [2, "Scarce / very expensive"]],
    drives: "Scarce labour penalises manual systems and rewards automation." },
  { group: "Demand & strategy", id: "appetite", label: "Automation ceiling", type: "select", def: 2,
    options: [[0, "Manual only (forklifts, static rack)"], [1, "Mechanized (semi-auto, conveyor, VLM)"], [2, "Fully automated (AS/RS, robots)"]],
    drives: "HARD FILTER — technologies above this level are excluded." },
  { group: "Demand & strategy", id: "budget", label: "CAPEX tier", type: "select", def: 1,
    options: [[0, "Low"], [1, "Medium"], [2, "High"]],
    drives: "HARD FILTER — Low CAPEX excludes fully automated systems. Also shifts points." },
];

/** The figures the engine computes from the answers: rules can use them too, they are not asked. */
export const DERIVED = ["ppSku", "pPosD", "pMoves", "g"] as const;
/** Every name a rule may use. The server checks the rules against the same list. */
export const RULE_FIELDS: string[] = [...CRITERIA.map((c) => c.id), ...DERIVED];

export const defaults = (): Record<string, string | number | boolean> =>
  Object.fromEntries(CRITERIA.map((c) => [c.id, c.def]));
