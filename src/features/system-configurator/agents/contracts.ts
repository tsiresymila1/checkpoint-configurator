/** What the three agents hand to one another (see pipeline.ts). Analyser → `ClientBrief` → Designer → `DesignProposal` →
 *  Engineering → `EngineeringReport`, whose required changes go back to the designer until the verdict is `pass`. */

export type ClientBrief = {
  site: { clearHeightIn?: number; postalCode?: string };
  /** The loaded pallets to store (inches, pounds), as the configurator takes them. */
  skus: { id: string; name: string; l: number; w: number; h: number; wt: number }[];
  requirements: { palletPositions?: number; beamLevels?: number; floorPallets?: boolean; aisleIn?: number; system?: "selective" };
  /** What was supposed for lack of information, and what still has to be asked. */
  assumptions: string[];
  openQuestions: string[];
};

export type Change = { key: string; value: unknown; reason: string };

export type DesignProposal = { config: Record<string, unknown>; rationale: string[] };

export type EngineeringReport = {
  verdict: "pass" | "fail" | "needs_review";
  checks: { s: "ok" | "warn" | "bad"; t: string }[];
  requiredChanges: Change[];
};

export type AgentRole = "design" | "engineering";
