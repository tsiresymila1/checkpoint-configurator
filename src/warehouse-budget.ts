import {
  activity,
  buildingResult,
  fleet,
  layout,
  trucks,
  type Study,
} from "./warehouse-study.ts";
import { storageRules } from "./warehouse-systems.ts";
/** A line the person added to the budget: what it is, how many, at what unit price. */
export type CustomLine = { id: string; label: string; unit: string; qty: number; rate: number };
export type Budget = {
  positionRates: Record<string, number>;
  truckRates: Record<string, number>;
  fleet: number | null;
  buildingRate: number;
  installation: number;
  freight: number;
  contingency: number;
  effectiveDate: string;
  /** Unit price of the parts of the racking, by part (see partKey). */
  partPrices?: Record<string, number>;
  /** Unit price of the other lines of the budget (see extraLines). Absent or 0: not priced yet. */
  extras?: Record<string, number>;
  /** How far under and over the total the real cost can land, in %. */
  rangeLow?: number;
  rangeHigh?: number;
  /** Lines added by the person, beyond the fixed ones. */
  custom?: CustomLine[];
};
/** The lines beyond the racking, the trucks and the building: what each is counted on, from the layout. */
export const extraLines = [
  { id: "floor", group: "Building and site", label: "Floor preparation and anchoring", unit: "sqft of racking" },
  { id: "fire", group: "Building and site", label: "Fire protection (sprinklers)", unit: "sqft of building" },
  { id: "lighting", group: "Building and site", label: "Lighting", unit: "sqft of building" },
  { id: "chargers", group: "Handling", label: "Batteries and chargers", unit: "trucks" },
  { id: "guards", group: "Safety", label: "Rack end guards", unit: "guards" },
  { id: "columns", group: "Safety", label: "Column protectors", unit: "columns by the racking" },
  { id: "signage", group: "Safety", label: "Rack signage and location labels", unit: "positions" },
  { id: "software", group: "Project", label: "Warehouse software and controls", unit: "lot" },
  { id: "engineering", group: "Project", label: "Engineering and permits", unit: "lot" },
] as const;
export type BudgetLine = {
  id: string;
  group: string;
  label: string;
  unit: string;
  qty: number;
  rate: number;
  amount: number;
};
export type PricedPart = { key: string; qty: number };
export const newBudget = (): Budget => ({
  positionRates: {
    "Single Selective": 120,
    "Double Deep": 130,
    "Push Back": 250,
    "Drive In": 150,
    "Pallet Flow": 305,
    "2 Way Shuttle": 485,
    "4 Way Shuttle": 900,
  },
  truckRates: { counter: 48500, single: 62500, double: 72000, vna: 131500 },
  fleet: 2,
  buildingRate: 0,
  installation: 12,
  freight: 5,
  contingency: 8,
  effectiveDate: "",
  extras: {},
  rangeLow: 15,
  rangeHigh: 25,
});
/** `parts` are what has to be ordered for the whole layout: when each has its price, the storage is their sum. */
export function budgetResult(s: Study, b: Budget, parts: PricedPart[] = []) {
  const recommended = fleet(
      activity(s).peak,
      trucks.find((t) => t.id === s.truck)!,
    ).count,
    count = b.fleet ?? recommended;
  const byParts = parts.length > 0 && parts.every((p) => (b.partPrices?.[p.key] ?? 0) > 0),
    placed = layout(s),
    area = s.building.length * s.building.width,
    racked = placed.bays.reduce((n, x) => n + x.width * x.depth, 0),
    quantity: Record<string, number> = {
      floor: Math.round(racked),
      fire: Math.round(area),
      lighting: Math.round(area),
      chargers: count,
      guards: placed.rows * 2,
      // only the columns the trucks work around: within a truck aisle of a rack
      columns: buildingResult(s.building).columns.filter((c) =>
        placed.bays.some((x) => c.x > x.x - 12 && c.x < x.x + x.width + 12 && c.z > x.z - 4 && c.z < x.z + x.depth + 4),
      ).length,
      signage: placed.capacity,
      software: 1,
      engineering: 1,
    };
  const storage = Math.round(
      (byParts ? parts.reduce((n, p) => n + p.qty * b.partPrices![p.key], 0) : placed.capacity * b.positionRates[s.system]) * 100,
    ),
    handling = Math.round(count * b.truckRates[s.truck] * 100),
    building = Math.round(
      s.building.length * s.building.width * b.buildingRate * 100,
    ),
    lines: BudgetLine[] = extraLines.map((l) => {
      const rate = b.extras?.[l.id] ?? 0;
      return { ...l, qty: quantity[l.id], rate, amount: Math.round(quantity[l.id] * rate * 100) / 100 };
    }),
    added: BudgetLine[] = (b.custom ?? []).map((l) => ({ id: l.id, group: "Added by you", label: l.label, unit: l.unit, qty: l.qty, rate: l.rate, amount: Math.round(l.qty * l.rate * 100) / 100 })),
    all = [...lines, ...added],
    others = all.reduce((n, l) => n + Math.round(l.amount * 100), 0),
    subtotal = storage + handling + building + others;
  const installation = Math.round((subtotal * b.installation) / 100),
    freight = Math.round((subtotal * b.freight) / 100),
    contingency = Math.round((subtotal * b.contingency) / 100);
  return {
    currency: "CAD",
    basis: byParts ? ("parts" as const) : ("position" as const),
    scope: storageRules[s.system]?.mechanism.startsWith("shuttle")
      ? "Storage positions and feeding forklifts; excludes shuttle cars, lifts, conveyors and control software."
      : "Storage positions, handling trucks and optional building allowance.",
    recommended,
    fleet: count,
    storage: storage / 100,
    handling: handling / 100,
    building: building / 100,
    subtotal: subtotal / 100,
    installation: installation / 100,
    freight: freight / 100,
    contingency: contingency / 100,
    total: (subtotal + installation + freight + contingency) / 100,
    lines: all,
    others: others / 100,
    /** Lines with something to count and no price yet: the total is short by their cost. */
    unpriced:
      all.filter((l) => l.qty > 0 && l.rate === 0).length +
      (b.buildingRate === 0 ? 1 : 0),
    positions: placed.capacity,
    area,
    perPosition: placed.capacity ? (subtotal + installation + freight + contingency) / 100 / placed.capacity : 0,
    perSqft: area ? (subtotal + installation + freight + contingency) / 100 / area : 0,
    low: ((subtotal + installation + freight + contingency) * (1 - (b.rangeLow ?? 15) / 100)) / 100,
    high: ((subtotal + installation + freight + contingency) * (1 + (b.rangeHigh ?? 25) / 100)) / 100,
  };
}
