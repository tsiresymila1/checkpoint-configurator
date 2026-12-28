import type { Budget } from "../../warehouse-budget.ts";
import type { Study } from "../../warehouse-study.ts";

export type BuildingKind = "new" | "existing";
export type Industry = "general" | "food";
export type OperationType = "3pl" | "distribution" | "other";

/** What the person says about the operation. An absent value is unknown: it is never replaced by a guess in silence. */
export type Operation = {
  type?: OperationType;
  dockDoors?: number;
  skus?: number;
  targetPositions?: number;
  /** Pallets a day. */
  inbound?: number;
  outbound?: number;
  picking?: boolean;
  packing?: boolean;
  /** The truck the customer already has. */
  existingTruck?: string;
};

/** What Warehouse Wizard Lite keeps beside the study. */
export type LiteInput = {
  kind: BuildingKind;
  industry: Industry;
  postalCode: string;
  operation: Operation;
  /** The parts of the study a person has set, or accepted: the others are examples. */
  confirmed: { building?: boolean; grid?: boolean; zones?: boolean; products?: boolean };
};

/** The whole study: what is saved in this browser and what travels, encrypted, in a share link. */
export type Saved = { v: 2; name: string; study: Study; budget: Budget; lite: LiteInput };

/** What "Propose" gives at each step: the values, why, and what was missing to do better. */
export type Proposal<T> = { values: T; reason: string; missing: string[] };
