import { CRITERIA, type Option } from "./criteria.ts";
import type { Cond, Op } from "./engine.ts";

/** What the rule editor needs to show and build conditions: names, kinds of answer, a sentence for a condition.
 *  A condition the editor can build is "all of" or "any of" a list of simple tests (or one test). That covers every
 *  rule of the starter templates; a nested one is shown as text and edited as code. */

export type FieldInfo = { id: string; label: string; type: "toggle" | "select" | "num"; options?: Option[]; unit?: string; group: string };

const DERIVED: FieldInfo[] = [
  { id: "ppSku", label: "Pallets per SKU", type: "num", group: "Computed figures" },
  { id: "pPosD", label: "Design positions (with growth)", type: "num", unit: "positions", group: "Computed figures" },
  { id: "pMoves", label: "Peak pallet moves per hour", type: "num", unit: "/ hour", group: "Computed figures" },
  { id: "g", label: "Growth factor", type: "num", group: "Computed figures" },
];
/** "Pallets (reserve storage, full-pallet in/out)" → "Pallets": the name of a question without its explanation. */
const plain = (label: string) => label.split(" (")[0];

export const FIELDS: FieldInfo[] = [
  ...CRITERIA.map((c) => ({ id: c.id, label: plain(c.label), type: c.type, options: c.options, unit: c.unit, group: c.group }) as FieldInfo),
  ...DERIVED,
];
export const fieldInfo = (id: string): FieldInfo => FIELDS.find((f) => f.id === id) ?? { id, label: id, type: "num", group: "Other" };

export const OPS: Op[] = ["<", "<=", ">", ">=", "==", "!="];
export const OP_LABEL: Record<Op, string> = { "<": "<", "<=": "≤", ">": ">", ">=": "≥", "==": "=", "!=": "≠" };

/** One simple test: an answer is yes / no, or compared with a value or with another answer. */
export type Atom = {
  field: string;
  test: "yes" | "no" | "cmp";
  op: Op;
  value: string | number | boolean;
  /** When set, the answer is compared with this other answer (times a factor) instead of a value. */
  other?: string;
  times?: number;
};
export type Group = { mode: "all" | "any"; atoms: Atom[] };

/** A new test on a question, with a value that makes sense for it. */
export function newAtom(field = "H"): Atom {
  const info = fieldInfo(field);
  if (info.type === "toggle") return { field, test: "yes", op: "==", value: true };
  if (info.type === "select") return { field, test: "cmp", op: "==", value: info.options![0][0] };
  const range = CRITERIA.find((c) => c.id === field)?.range;
  return { field, test: "cmp", op: ">=", value: range ? range[0] : 0 };
}

const isBool = (c: Cond): c is { field: string } => "field" in c && Object.keys(c).length === 1;

function toAtom(c: Cond): Atom | null {
  if ("not" in c) return isBool(c.not) ? { field: c.not.field, test: "no", op: "==", value: false } : null;
  if (!("field" in c)) return null;
  if (!c.op) return { field: c.field, test: "yes", op: "==", value: true };
  if (c.other !== undefined) return { field: c.field, test: "cmp", op: c.op, value: 0, other: c.other, times: c.times ?? 1 };
  return { field: c.field, test: "cmp", op: c.op, value: c.value ?? 0 };
}

/** The condition as a list of tests, or null when it is nested deeper than the editor builds. */
export function toGroup(c: Cond): Group | null {
  if ("all" in c || "any" in c) {
    const mode = "all" in c ? "all" : "any";
    const atoms = ("all" in c ? c.all : (c as { any: Cond[] }).any).map(toAtom);
    return atoms.every(Boolean) ? { mode, atoms: atoms as Atom[] } : null;
  }
  const atom = toAtom(c);
  return atom ? { mode: "all", atoms: [atom] } : null;
}

function atomCond(a: Atom): Cond {
  if (a.test === "yes") return { field: a.field };
  if (a.test === "no") return { not: { field: a.field } };
  if (a.other !== undefined) return { field: a.field, op: a.op, other: a.other, ...(a.times && a.times !== 1 ? { times: a.times } : {}) };
  return { field: a.field, op: a.op, value: a.value };
}

export function fromGroup(g: Group): Cond {
  const parts = g.atoms.map(atomCond);
  if (parts.length === 1) return parts[0];
  return g.mode === "all" ? { all: parts } : { any: parts };
}

const valueText = (info: FieldInfo, value: Atom["value"]) => {
  const option = info.options?.find(([v]) => String(v) === String(value));
  const shown = option ? plain(option[1]) : String(value);
  return !option && info.unit && info.type === "num" ? `${shown} ${info.unit}` : shown;
};

function atomText(a: Atom): string {
  const info = fieldInfo(a.field);
  if (a.test === "yes") return `${info.label}: yes`;
  if (a.test === "no") return `${info.label}: no`;
  if (a.other !== undefined) {
    const other = fieldInfo(a.other);
    return `${info.label} ${OP_LABEL[a.op]} ${other.label}${a.times && a.times !== 1 ? ` × ${a.times}` : ""}`;
  }
  return `${info.label} ${OP_LABEL[a.op]} ${valueText(info, a.value)}`;
}

/** A condition in a sentence: "Pallets per SKU ≥ 2 and Pallets per SKU ≤ 6". */
export function describe(c: Cond): string {
  const group = toGroup(c);
  if (!group) return "A condition with nested groups (edit it as code)";
  return group.atoms.map(atomText).join(group.mode === "all" ? " and " : " or ");
}
