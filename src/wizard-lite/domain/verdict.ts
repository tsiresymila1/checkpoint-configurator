import { layout, truckOf, trucks, type Study } from "../../warehouse-study.ts";
import { applicationOf, blockers, mostPositions, movements, type Option } from "./applications.ts";
import { narrowAisles, rowsEdited } from "./rows.ts";
import { rules } from "./rules.ts";
import { slabAdvice, slabCheck } from "./slab.ts";
import type { LiteInput } from "./types.ts";

export type Check = { label: string; state: "ok" | "problem" | "unchecked"; detail: string };
export type Verdict = {
  kind: "fit" | "small" | "large" | "incompatible" | "unknown";
  title: string;
  asked: number;
  /** The most positions with this way of storing, or those of the rows as a person drew them. */
  possible: number;
  checks: Check[];
  next: string[];
};
const n = (v: number) => Math.round(v).toLocaleString("en-CA");

/** Does the building suit what is asked? Whatever has not been checked is said, never counted as good. */
export function verdict(study: Study, lite: LiteInput, options: Option[]): Verdict {
  const asked = study.products.reduce((sum, p) => sum + p.demand, 0),
    drawn = rowsEdited(study),
    result = layout(study),
    possible = drawn ? result.capacity : mostPositions(study),
    stopped = blockers(study, lite.operation),
    narrow = narrowAisles(study),
    low = result.allocations.filter((a) => !a.levels),
    truck = truckOf(study),
    staging = study.zones?.some((z) => z.kind === "staging"),
    missing = [
      ...(lite.confirmed.building ? [] : ["the size of the building"]),
      ...(lite.confirmed.products ? [] : ["the pallets to store"]),
      ...(asked ? [] : ["the number of pallet positions"]),
    ];
  const checks: Check[] = [
    { label: "Pallet positions", state: possible >= asked ? "ok" : "problem", detail: `${n(asked)} asked, ${n(possible)} possible${drawn ? " with the rows as drawn" : ""}` },
    { label: "Building height", state: low.length ? "problem" : "ok", detail: low.length ? `${low.map((a) => a.name).join(", ")} does not fit under the roof or within the reach of the truck` : result.allocations.map((a) => `${a.name}: ${a.levels} levels`).join(", ") },
    { label: "Truck and aisle", state: stopped.length || narrow.length ? "problem" : "ok", detail: [...stopped, ...narrow.slice(0, 2)].join(" ") || `${truck.name}, ${truck.aisle} ft aisle` },
    { label: "Pallet weight", state: study.products.every((p) => p.weight) ? "ok" : "unchecked", detail: study.products.every((p) => p.weight) ? "Within the limit of the truck" : "Give the weight of every pallet" },
    { label: "Staging area", state: staging ? "ok" : "unchecked", detail: staging ? "Kept free of racking" : "No staging area on the plan" },
    { label: "Floor slab", ...slabCheck(study, lite.slab) },
  ];
  if (stopped.length && checks[3].state === "ok") checks[3] = { ...checks[3], state: study.products.some((p) => p.weight! > truck.load) ? "problem" : "ok", detail: study.products.some((p) => p.weight! > truck.load) ? "Over the limit of the truck" : checks[3].detail };
  const short = asked - possible,
    better = options.filter((o) => !o.blocked.length && o.most > possible).sort((a, b) => Number(!!a.caution) - Number(!!b.caution) || a.missing - b.missing || b.aisle - a.aisle)[0],
    next: string[] = [];
  const base = { asked, possible, checks, next };
  if (missing.length) {
    next.push(`Give ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")}.`);
    return { ...base, kind: "unknown", title: "Not enough information" };
  }
  if (better && (short > 0 || stopped.length)) next.push(`${better.application.name} with a ${better.application.truckName} holds ${n(better.most)} positions${better.missing ? "" : ", enough for what is asked"}.`);
  const chosen = applicationOf(study), caution = options.find((o) => o.application.id === chosen?.id)?.caution;
  if (caution) next.push(`${chosen!.name}: ${caution}`);
  if (movements(lite.operation) >= rules.intensive.value) next.push(`${n(movements(lite.operation))} pallets move each day: a shuttle or an automated system deserves a study with Checkpoint.`);
  const floor = checks[5].state === "problem", hint = floor ? undefined : slabAdvice(study, lite.slab);
  if (hint) next.push(hint);
  if (low.length || stopped.length || narrow.length || floor || !possible) {
    if (narrow.length) next.push(`Widen the aisles in Storage layout: a ${truck.name.toLowerCase()} truck needs ${trucks.find((t) => t.id === study.truck)!.aisle} ft.`);
    if (low.length) next.push("Lower the pallets, or look for a higher building.");
    if (floor) next.push(slabAdvice(study, lite.slab)!);
    if (!next.length) next.push("Ask Checkpoint for another way of storing.");
    return { ...base, kind: "incompatible", title: "Not compatible as it is" };
  }
  if (short > 0) {
    if (lite.kind === "new") next.push("The columns can still move: try another column grid in Storage layout.");
    const zones = (study.zones ?? []).reduce((sum, z) => sum + z.width * z.length, 0),
      storage = study.building.length * study.building.width - zones,
      more = Math.ceil((short / (possible / storage)) / 100) * 100;
    next.push(`About ${n(more)} sqft more of storage would be needed with this way of storing.`);
    return { ...base, kind: "small", title: `Too small: ${n(short)} positions missing` };
  }
  if (possible > asked) next.push(`Room for ${n(possible - asked)} more positions.`);
  const used = asked / possible, large = used < rules.largeUnder.value;
  if (large) next.push(lite.kind === "new" ? "A smaller building would hold what is asked. Keep this size only for a growth you can name." : "Look for a smaller building, or plan what the rest is for: growth, another activity, a sublease.");
  next.push("Send the study to Checkpoint to confirm the slab, the fire protection and the engineering.");
  if (large) return { ...base, kind: "large", title: `Too large: ${Math.round(used * 100)} % of its positions needed` };
  return { ...base, kind: "fit", title: "Good fit for the positions asked" };
}
