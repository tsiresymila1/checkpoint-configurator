import type { Study } from "../../warehouse-study";
import type { LiteInput, Saved } from "../domain/types";

/** What every step receives: the study, and the one way to change it. */
export type StepProps = {
  saved: Saved;
  setStudy: (change: (s: Study) => Study) => void;
  setLite: (change: Partial<LiteInput>) => void;
  /** Both together, as one change. */
  change: (next: (s: Saved) => Saved) => void;
};
export const fmt = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 1 });
