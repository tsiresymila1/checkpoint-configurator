import type { Study } from "../../warehouse-study.ts";
import type { PlanDrawing } from "./plan.ts";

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

/** What is known of the floor. A limit is only ever the one the customer or an engineer gave. */
export type Slab = {
  /** Inches. */
  thickness?: number;
  /** Strength of the concrete (psi), ground under it, and side of the base plates (in). Absent: not known. */
  strength?: number;
  ground?: "clay" | "sand" | "gravel";
  plate?: number;
  /** Laid on the ground, or carried by piles or a floor below. */
  support?: "ground" | "suspended";
  /** Pounds under one post, and pounds per square foot. */
  postLimit?: number;
  areaLimit?: number;
};

/** What Warehouse Wizard Lite keeps beside the study. */
export type LiteInput = {
  kind: BuildingKind;
  industry: Industry;
  postalCode: string;
  operation: Operation;
  slab: Slab;
  /** The projects made from the other buildings of the same page. */
  siblings?: { id: string; name: string; index: number }[];
  /** The page the building was drawn from, when there is one. */
  plan?: PlanDrawing;
  skuSettings?: Record<string, typeof import("../../PalletCalculator").palletDefaults>;
  /** The parts of the study a person has set, or accepted: the others are examples. */
  confirmed: { building?: boolean; grid?: boolean; zones?: boolean; products?: boolean };
};

/** A cost the person adds to the range of the budget. */
export type OwnCost = { id: string; label: string; amount: number };

/** The whole study: what a project keeps and what travels, encrypted, in a share link. It holds no price of Checkpoint. */
export type Saved = { v: 2; name: string; study: Study; costs: OwnCost[]; lite: LiteInput };

/** What "Propose" gives at each step: the values, why, and what was missing to do better. */
export type Proposal<T> = { values: T; reason: string; missing: string[] };
