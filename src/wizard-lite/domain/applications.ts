import { layout, truckOf, trucks, type Study } from "../../warehouse-study.ts";
import { rules } from "./rules.ts";
import type { Operation } from "./types.ts";

/** The ways of storing offered in Lite. The truck comes with the way of storing, never the other way round. */
export const applications = [
  { id: "selective-counter", name: "Single selective", truckName: "counterbalance truck", system: "Single Selective", truck: "counter" },
  { id: "selective-reach", name: "Single selective", truckName: "reach truck", system: "Single Selective", truck: "single" },
  { id: "double-deep", name: "Double deep", truckName: "double reach truck", system: "Double Deep", truck: "double" },
  { id: "vna", name: "Very narrow aisle", truckName: "VNA truck", system: "Single Selective", truck: "vna" },
] as const;
export type Application = (typeof applications)[number];

export const applicationOf = (s: Study) => applications.find((a) => a.system === s.system && a.truck === s.truck);

/** The study with this way of storing. Another truck means another aisle, and rows to draw again. */
export function withApplication(s: Study, a: Application): Study {
  const { rows: _r, rowsKey: _k, tunnels: _t, aisle: _a, paired: _p, ...rest } = s;
  return { ...rest, system: a.system, truck: a.truck, ...(a.system === "Double Deep" ? { paired: true } : {}) };
}

/** The most positions the storage area can hold, whatever is asked, with the products in their proportions. */
export function mostPositions(s: Study): number {
  const { rows: _r, rowsKey: _k, tunnels: _t, ...rest } = s,
    total = s.products.reduce((n, p) => n + p.demand, 0),
    scale = 2_000_000 / Math.max(1, total);
  return layout({ ...rest, products: s.products.map((p) => ({ ...p, demand: total ? Math.round(p.demand * scale) : 1_000_000 })) }).capacity;
}

export type Option = { application: Application; aisle: number; most: number; missing: number; spare: number; blocked: string[]; /** Why it does not suit this operation, although it fits. */ caution?: string };

/** What stops a way of storing here, in plain words. */
export function blockers(s: Study, op: Operation): string[] {
  const truck = truckOf(s),
    out: string[] = [];
  for (const p of s.products) if (p.weight && p.weight > truck.load) out.push(`${p.name} weighs ${p.weight.toLocaleString("en-CA")} lb; this truck lifts ${truck.load.toLocaleString("en-CA")} lb.`);
  if (op.existingTruck && op.existingTruck !== s.truck) out.push(`The customer has a ${trucks.find((t) => t.id === op.existingTruck)?.name} truck.`);
  return out;
}

/** Pallets in and out a day. */
export const movements = (op: Operation) => (op.inbound ?? 0) + (op.outbound ?? 0);

/** Two pallets deep, the one behind waits for the one in front: that needs several pallets of a product, and few movements. */
function caution(a: Application, op: Operation, positions: number): string | undefined {
  if (a.system !== "Double Deep" || !positions) return undefined;
  const each = op.skus ? positions / op.skus : Infinity, moved = movements(op) / positions;
  if (each < rules.deepPallets.value) return `About ${each < 1.5 ? "1 pallet" : `${Math.round(each)} pallets`} for each product: the pallet behind would often be another product.`;
  if (moved >= rules.busyShare.value) return `${movements(op).toLocaleString("en-CA")} pallets move each day, ${Math.round(moved * 100)} % of the positions: one pallet would often block another.`;
}

/** What would make the proposal better. */
export const missingFor = (op: Operation) => [...(op.skus ? [] : ["number of different products"]), ...(movements(op) ? [] : ["pallets in and out a day"])];

/** Every way of storing on the same building, zones and products. */
export function compare(s: Study, op: Operation): Option[] {
  const demand = s.products.reduce((n, p) => n + p.demand, 0);
  return applications.map((application) => {
    const study = withApplication(s, application),
      most = mostPositions(study);
    return { application, aisle: truckOf(study).aisle, most, missing: Math.max(0, demand - most), spare: Math.max(0, most - demand), blocked: [...blockers(study, op), ...(most ? [] : ["No rack fits."])], caution: caution(application, op, demand) };
  });
}

/** Among what suits the products and the movements: the widest aisle that holds what is asked, or else the most positions. Undefined when
 *  nothing is possible. */
export function proposeApplication(options: Option[]): { option: Option; reason: string } | undefined {
  const able = options.filter((o) => !o.blocked.length), suited = able.filter((o) => !o.caution), open = suited.length ? suited : able;
  if (!open.length) return undefined;
  const left = suited.length ? able.find((o) => o.caution) : undefined,
    why = left ? ` ${left.application.name} is left out. ${left.caution} The limit is a working assumption.` : "";
  // Direct access to every pallet before density: a wider aisle and a common truck suit most operations.
  const enough = open.filter((o) => !o.missing && o.application.system === "Single Selective").sort((a, b) => b.aisle - a.aisle)[0] ?? open.find((o) => !o.missing);
  if (enough) return { option: enough, reason: `It holds the positions asked, with ${enough.aisle} ft aisles.${enough.application.truck === "vna" ? " This is a specialised truck: check that the customer accepts it." : ""}${why} Checkpoint confirms the choice.` };
  const best = [...open].sort((a, b) => b.most - a.most)[0];
  return { option: best, reason: `None holds the positions asked; this one holds the most (${best.most.toLocaleString("en-CA")}).${why}` };
}
