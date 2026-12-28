import { activity, fleet, trucks, type Product, type Shift, type Study } from "../../warehouse-study.ts";
import { rules } from "./rules.ts";
import type { Operation } from "./types.ts";

/** Pallets a day, as the single shift the engine counts trucks from. Unknown volumes count for nothing. */
export function shiftsOf(op: Operation, hours = rules.hours.value): Shift[] {
  return [{ id: "day", name: "Day", inbound: (op.inbound ?? 0) / hours, outbound: (op.outbound ?? 0) / hours, hours, operators: 0 }];
}

/** Trucks and drivers for the volumes given; undefined when no volume is known. */
export function handling(study: Study, op: Operation) {
  if (!op.inbound && !op.outbound) return undefined;
  const hours = study.shifts.reduce((n, s) => n + s.hours, 0),
    count = fleet(activity(study).peak, trucks.find((t) => t.id === study.truck)!).count;
  return { trucks: count, people: count, hours };
}

/** The positions shared between the products as they are shared now; the last one takes the rounding. */
export function shareTarget(products: Product[], target: number): Product[] {
  const total = products.reduce((n, p) => n + p.demand, 0);
  let left = target;
  return products.map((p, i) => {
    const demand = i === products.length - 1 ? left : Math.min(left, Math.round(target * (total ? p.demand / total : 1 / products.length)));
    left -= demand;
    return { ...p, demand };
  });
}

/** One product set to a share of the target, in %; the others keep their proportions. */
export function setShare(products: Product[], id: string, percent: number): Product[] {
  const total = products.reduce((n, p) => n + p.demand, 0),
    mine = Math.round((total * Math.min(100, Math.max(0, percent))) / 100),
    others = shareTarget(products.filter((p) => p.id !== id), total - mine);
  return products.map((p) => (p.id === id ? { ...p, demand: mine } : others.find((o) => o.id === p.id)!));
}
export const shareOf = (products: Product[], p: Product) => {
  const total = products.reduce((n, x) => n + x.demand, 0);
  return total ? Math.round((p.demand / total) * 100) : 0;
};
