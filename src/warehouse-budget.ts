import {
  activity,
  fleet,
  layout,
  trucks,
  systems,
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
};
export const newBudget = (): Budget => ({
  positionRates: Object.fromEntries(systems.map((s) => [s, 0])),
  truckRates: Object.fromEntries(trucks.map((t) => [t.id, 0])),
  fleet: null,
  buildingRate: 0,
  installation: 0,
  freight: 0,
  contingency: 0,
  effectiveDate: "",
});
export function budgetResult(s: Study, b: Budget) {
  const recommended = fleet(
      activity(s).peak,
      trucks.find((t) => t.id === s.truck)!,
    ).count,
    count = b.fleet ?? recommended;
  const storage = Math.round(
      layout(s).capacity * b.positionRates[s.system] * 100,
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
