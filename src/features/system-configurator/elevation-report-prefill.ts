/** What the elevation report can take from the project, so that it is not typed again. Only what the project really says:
 *  the allowable load is never guessed. */
export type ReportPrefill = {
  clientName: string;
  projectId: string;
  clearHeightIn: number;
  clearHeightFrom: string;
};

const METRE_IN = 39.3700787;

export function reportPrefill(project: any): ReportPrefill {
  const name = String(project?.name ?? "").replace(/\s*\(zoho\)\s*$/i, "").trim();
  const link = project?.zoho_link;
  // "D-0523 - Client - Deal", the way projects are named in Zoho
  const named = /^([A-Z]-\d{3,})\s+-\s+(.+?)(?:\s+-\s+.+)?$/.exec(name);
  const asked = (project?.requirements ?? []).find((r: any) => r.key === "height" && r.confirmed && r.value > 0);
  const study = Number(project?.tool_settings?.warehouse?.building?.height) || 0;
  return {
    clientName: link?.deal?.account || named?.[2] || name,
    projectId: link?.deal?.number || named?.[1] || /\b[A-Z]-\d{3,}\b/.exec(name)?.[0] || "",
    clearHeightIn: asked ? Math.round(asked.value * METRE_IN) : Math.round(study * 12),
    clearHeightFrom: asked ? "the confirmed clear height of the project" : study ? "the building of the WH Wizard" : "",
  };
}
