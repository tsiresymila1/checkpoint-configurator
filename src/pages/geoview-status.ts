/** Where a deal stands, from its CRM stage: finished (COMPLETED), lost (CLOSED LOST) or still being worked on. */
export type DealStatus = { key: "done" | "lost" | "open" | "none"; label: string };

const DONE = ["completed", "closedwon"];
const LOST = ["closedlost"];

export function dealStatus(stage?: string): DealStatus {
  const key = (stage ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (!key) return { key: "none", label: "No stage" };
  if (DONE.includes(key)) return { key: "done", label: "Done" };
  if (LOST.includes(key)) return { key: "lost", label: "Lost" };
  return { key: "open", label: "In progress" };
}

/** "FINAL INVOICE" -> "Final invoice" (Zoho keeps the stages in capitals). */
export function stageLabel(stage?: string) {
  const text = (stage ?? "").trim().toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

/** How many deals are done, in progress or lost: the status of an account. */
export function statusCounts(deals: { stage?: string }[]) {
  const counts = { done: 0, open: 0, lost: 0, none: 0 };
  for (const deal of deals) counts[dealStatus(deal.stage).key] += 1;
  return counts;
}
