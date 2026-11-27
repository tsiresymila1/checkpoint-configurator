import { numeric } from "./filters.ts";
import type { Attribute } from "./types";

/** The categories whose products are handling equipment (trucks, vehicles, robots): the ones a storage system is
 *  paired with. Their names are the client's. */
export const EQUIPMENT_CATEGORIES = ["Material Handling Equipment", "Automation – Vehicles and Robots"];
export const isEquipmentCategory = (name: string | undefined) =>
  !!name && EQUIPMENT_CATEGORIES.some((c) => c.toLocaleLowerCase() === name.trim().toLocaleLowerCase());

type Spec = { attributes: Attribute[] };
const key = (text: string) => text.trim().toLocaleLowerCase();
/** The number a product gives for a specification, or null when it does not say. */
export function figure(product: Spec, label: string): number | null {
  const found = product.attributes.find((a) => key(a.label) === key(label));
  return found ? numeric(found.value) : null;
}

export type Check = {
  label: string;
  status: "ok" | "fail" | "unknown";
  /** What was compared, in words ("lifts to 9 m, the system stores up to 11 m"). */
  detail: string;
};
export type Verdict = "fits" | "check" | "no";

/** Is a machine right for a storage system? The three comparisons come from the specifications both carry:
 *  the machine lifts at least as high as the system stores, needs no more aisle than the system gives, and carries
 *  at least the load the system takes. A specification one of them does not state is "to check", never a refusal. */
export function checkEquipment(storage: Spec, machine: Spec): { verdict: Verdict; checks: Check[] } {
  const compare = (
    label: string,
    storageLabel: string,
    machineLabel: string,
    holds: (storage: number, machine: number) => boolean,
    say: (storage: number, machine: number) => string,
  ): Check => {
    const s = figure(storage, storageLabel);
    const m = figure(machine, machineLabel);
    if (s === null || m === null) {
      const missing = s === null && m === null ? "neither states it" : s === null ? "the system does not state it" : "the machine does not state it";
      return { label, status: "unknown", detail: `To check: ${missing}` };
    }
    return { label, status: holds(s, m) ? "ok" : "fail", detail: say(s, m) };
  };
  const checks = [
    compare("Height", "Max storage height", "Lift height", (s, m) => m >= s, (s, m) => `Lifts to ${m} m, the system stores up to ${s} m`),
    compare("Aisle", "Aisle width", "Min aisle width", (s, m) => m <= s, (s, m) => `Needs ${m} m of aisle, the system gives ${s} m`),
    compare("Load", "Load capacity", "Load capacity", (s, m) => m >= s, (s, m) => `Carries ${m} kg, the system takes ${s} kg`),
  ];
  const verdict: Verdict = checks.some((c) => c.status === "fail") ? "no" : checks.every((c) => c.status === "ok") ? "fits" : "check";
  return { verdict, checks };
}

/** Is the machine within the budget? A machine without a price is kept ("price on request"): only a known price above
 *  the budget leaves it out. `budget` null = no limit. */
export function withinBudget(machine: Spec, budget: number | null): boolean {
  if (budget === null) return true;
  const price = figure(machine, "Price");
  return price === null || price <= budget;
}

const RANK: Record<Verdict, number> = { fits: 0, check: 1, no: 2 };
/** The machines for a system, the ones that fit first (then the ones to check), the cheapest first inside each. */
export function rankEquipment<T extends Spec>(storage: Spec, machines: T[], budget: number | null) {
  return machines
    .filter((m) => withinBudget(m, budget))
    .map((machine) => ({ machine, ...checkEquipment(storage, machine) }))
    .sort((a, b) => RANK[a.verdict] - RANK[b.verdict] || (figure(a.machine, "Price") ?? Infinity) - (figure(b.machine, "Price") ?? Infinity));
}
