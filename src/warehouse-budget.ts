import {
  activity,
  fleet,
  layout,
  trucks,
  type Study,
} from "./warehouse-study.ts";
import { storageRules } from "./warehouse-systems.ts";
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
});
/** `parts` are what has to be ordered for the whole layout: when each has its price, the storage is their sum. */
export function budgetResult(s: Study, b: Budget, parts: PricedPart[] = []) {
  const recommended = fleet(
      activity(s).peak,
      trucks.find((t) => t.id === s.truck)!,
    ).count,
    count = b.fleet ?? recommended;
  const byParts = parts.length > 0 && parts.every((p) => (b.partPrices?.[p.key] ?? 0) > 0);
  const storage = Math.round(
      (byParts ? parts.reduce((n, p) => n + p.qty * b.partPrices![p.key], 0) : layout(s).capacity * b.positionRates[s.system]) * 100,
    ),
    handling = Math.round(count * b.truckRates[s.truck] * 100),
    building = Math.round(
      s.building.length * s.building.width * b.buildingRate * 100,
    ),
    subtotal = storage + handling + building;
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
  };
}
