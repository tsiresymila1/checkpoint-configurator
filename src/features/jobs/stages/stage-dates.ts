import type { Stage } from "@/features/jobs/types";
import { showDate } from "@/lib/dates";

/** What the dates of a stage say, in a few words. */
export function stageDates({ done_on, planned_on, late }: Pick<Stage, "done_on" | "planned_on" | "late">) {
  if (done_on) return `Finished ${showDate(done_on)}`;
  if (!planned_on) return "No date yet";
  return `${late ? "Late, planned" : "Planned"} ${showDate(planned_on)}`;
}
