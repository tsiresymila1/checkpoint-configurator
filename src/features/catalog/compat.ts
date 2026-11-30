import { numeric } from "./filters.ts";
import { formatFeet, lengthUnit, toMeters } from "./units.ts";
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

/** The text a product gives for a specification ("" when it does not say). */
export function textOf(product: Spec, label: string): string {
  return product.attributes.find((a) => key(a.label) === key(label))?.value.trim() ?? "";
}
/** A list written in a text specification: "Reach truck, Counterbalance forklift" (a comma or a semicolon between items). */
export const splitList = (text: string): string[] => text.split(/[,;]/).map((t) => t.trim()).filter(Boolean);

/** The unit loads a shop filter works on (the SKU Wizard knows pallets, cases, totes and single units). */
export const LOADS = ["Pallet", "Case / carton", "Tote / bin", "Unit"] as const;
export type Load = (typeof LOADS)[number];
const LOAD_WORDS: [RegExp, Load][] = [
  [/^pallets?$/, "Pallet"],
  [/^(cases?|cartons?|case \/ cartons?)$/, "Case / carton"],
  [/^(totes?|bins?|tote \/ bins?)$/, "Tote / bin"],
  [/^(units?|pieces?|eaches|each|each \/ pieces?)$/, "Unit"],
];
export function canonicalLoad(text: string): Load | null {
  const t = key(text);
  return LOAD_WORDS.find(([re]) => re.test(t))?.[1] ?? null;
}
/** The loads a product says it handles: its list "Unit loads handled", else its single "Product type". None = it does not say. */
export function unitLoads(product: Spec): Load[] {
  const list = splitList(textOf(product, "Unit loads handled")).length ? splitList(textOf(product, "Unit loads handled")) : splitList(textOf(product, "Product type"));
  return [...new Set(list.flatMap((t) => canonicalLoad(t) ?? []))];
}
/** The loads the visitor ticked in the operation (pallets, cases, totes, units). */
export function loadsOf(answers: Record<string, any>): Load[] {
  return [answers.hPallet && "Pallet", answers.hCase && "Case / carton", answers.hTote && "Tote / bin", answers.hEach && "Unit"].filter(Boolean) as Load[];
}
/** Does a product suit the loads ticked? One that does not say what it handles is kept: it is not ruled out. */
export function handlesLoads(product: Spec, selected: Load[]): boolean {
  const mine = unitLoads(product);
  return !mine.length || mine.some((l) => selected.includes(l));
}

/** A storage system is a product that lists the machines it works with. */
export const isStorage = (product: Spec) => splitList(textOf(product, "Compatible equipment")).length > 0;

/** The storage systems a machine works with, among those chosen (their numbers in the list). Nothing chosen: all fits. */
export function worksWith(storages: Spec[], machine: Spec, site?: Site): number[] {
  return storages.flatMap((s, i) => (checkEquipment(s, machine, site).verdict === "no" ? [] : [i]));
}

/** The height the machine has to reach: what the system stores, or what the building leaves when that is lower (and when the
 *  system does not say how high it goes, the building alone decides). */
function heightCheck(storage: Spec, machine: Spec, site?: Site): Check {
  const stores = lengthOf(storage, "Max storage height");
  const building = site?.usableHeightM !== undefined && site.usableHeightM > 0 ? site.usableHeightM : null;
  const lift = lengthOf(machine, "Lift height");
  const needed = stores !== null && building !== null ? Math.min(stores, building) : (stores ?? building);
  if (needed === null || lift === null) {
    const missing = needed === null && lift === null ? "neither states it" : needed === null ? "the system does not state it" : "the machine does not state it";
    return { label: "Height", status: "unknown", detail: `To check: ${missing}` };
  }
  const byBuilding = building !== null && (stores === null || building < stores);
  const reason = byBuilding ? `the building leaves ${formatFeet(building!)}` : `the system stores up to ${formatFeet(stores!)}`;
  return { label: "Height", status: lift >= needed - 1e-6 ? "ok" : "fail", detail: `Lifts to ${formatFeet(lift)}, ${reason}` };
}

/** A length a product gives for a specification, in metres whatever unit it was written in (feet, inches, metres...).
 *  A value with no unit is read in feet, the unit of the shop. */
export function lengthOf(product: Spec, label: string): number | null {
  const found = product.attributes.find((a) => key(a.label) === key(label));
  const n = found ? numeric(found.value) : null;
  return found && n !== null ? toMeters(n, lengthUnit(found.unit) ?? "ft") : null;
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
/** What the project says of the building: the height the racking can use (the clear height less the room under the
 *  sprinklers), in metres. A machine has to reach no higher than that, whatever a system could store. */
export type Site = { usableHeightM?: number };

export function checkEquipment(storage: Spec, machine: Spec, site?: Site): { verdict: Verdict; checks: Check[] } {
  const compare = (
    label: string,
    storageLabel: string,
    machineLabel: string,
    holds: (storage: number, machine: number) => boolean,
    say: (storage: number, machine: number) => string,
    read: (product: Spec, label: string) => number | null = figure,
  ): Check => {
    const s = read(storage, storageLabel);
    const m = read(machine, machineLabel);
    if (s === null || m === null) {
      const missing = s === null && m === null ? "neither states it" : s === null ? "the system does not state it" : "the machine does not state it";
      return { label, status: "unknown", detail: `To check: ${missing}` };
    }
    return { label, status: holds(s, m) ? "ok" : "fail", detail: say(s, m) };
  };
  // The type: a system lists the machine types it works with (drive-in racking has no use for a VNA truck).
  const wanted = splitList(textOf(storage, "Compatible equipment"));
  const kind = textOf(machine, "Equipment type");
  const typeCheck: Check[] = wanted.length
    ? [
        !kind
          ? { label: "Type", status: "unknown", detail: "To check: the machine has no type" }
          : wanted.some((w) => key(w) === key(kind))
            ? { label: "Type", status: "ok", detail: `A ${kind.toLowerCase()} works with this system` }
            : { label: "Type", status: "fail", detail: `A ${kind.toLowerCase()} is not used with this system` },
      ]
    : [];
  const checks = [
    ...typeCheck,
    heightCheck(storage, machine, site),
    compare("Aisle", "Aisle width", "Min aisle width", (s, m) => m <= s + 1e-6, (s, m) => `Needs ${formatFeet(m)} of aisle, the system gives ${formatFeet(s)}`, lengthOf),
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
export function rankEquipment<T extends Spec>(storage: Spec, machines: T[], budget: number | null, site?: Site) {
  return machines
    .filter((m) => withinBudget(m, budget))
    .map((machine) => ({ machine, ...checkEquipment(storage, machine, site) }))
    .sort((a, b) => RANK[a.verdict] - RANK[b.verdict] || (figure(a.machine, "Price") ?? Infinity) - (figure(b.machine, "Price") ?? Infinity));
}
