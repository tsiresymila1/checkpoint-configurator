/** What the capacity sign can take from the project, so that it is not typed again. Only what the project really says:
 *  the allowable load, the PHSR reference and the approval date are never guessed. */
export type SignPrefill = {
  clientName: string;
  projectId: string;
  drawingRef: string;
  /** Every drawing file of the project, to choose from. */
  drawings: string[];
  clearHeightIn: number;
  clearHeightFrom: string;
};

const METRE_IN = 39.3700787;

export function signPrefill(project: any): SignPrefill {
  const name = String(project?.name ?? "").replace(/\s*\(zoho\)\s*$/i, "").trim();
  const link = project?.zoho_link;
  // "D-0523 - Client - Deal", the way projects are named in Zoho
  const named = /^([A-Z]-\d{3,})\s+-\s+(.+?)(?:\s+-\s+.+)?$/.exec(name);
  const drawings = [...(project?.documents ?? []), ...(link?.client_data?.files ?? [])]
    .map((f: any) => String(f?.name ?? ""))
    .filter((f) => /\.dwg$/i.test(f));
  const asked = (project?.requirements ?? []).find((r: any) => r.key === "height" && r.confirmed && r.value > 0);
  const study = Number(project?.tool_settings?.warehouse?.building?.height) || 0;
  return {
    clientName: link?.deal?.account || named?.[2] || name,
    projectId: link?.deal?.number || named?.[1] || /\b[A-Z]-\d{3,}\b/.exec(name)?.[0] || "",
    drawingRef: drawings.sort().at(-1) ?? "",
    drawings: [...new Set(drawings)],
    clearHeightIn: asked ? Math.round(asked.value * METRE_IN) : Math.round(study * 12),
    clearHeightFrom: asked ? "the confirmed clear height of the project" : study ? "the building of the WH Wizard" : "",
  };
}

const same = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The address of the one Zoho account that has exactly this name; none when there is no such account, or several. */
export function accountAddress(items: Array<{ name?: string; address?: string }>, client: string): string {
  const found = items.filter((i) => same(i.name) === same(client) && i.address);
  return found.length === 1 ? found[0].address! : "";
}
