/** The three agents in a row, by rules: the Analyser turns what the project knows into a brief, the Designer proposes,
 *  Engineering refuses or accepts. No language model is called here; one can replace any of the three steps. */
import { evaluate } from "../domain/evaluate.ts";
import { reviewConfiguration } from "./tools.ts";
import type { ClientBrief, DesignProposal, EngineeringReport } from "./contracts.ts";

const METRE_IN = 39.3700787;

export type Requirement = { key: string; value: number | null; confirmed?: boolean };

/** The Analyser: the products chosen, the building, and the requirements a person has confirmed. */
export function briefFromProject(skus: ClientBrief["skus"], clearHeightIn: number, requirements: Requirement[] = []): ClientBrief {
  const known = (key: string) => requirements.find((r) => r.key === key && r.confirmed && Number(r.value) > 0)?.value ?? undefined;
  const levels = known("levels"),
    aisle = known("aisle"),
    target = known("target");
  const assumptions = ["Single row, pallets on the floor, standard roll-form steel already chosen on screen."];
  const openQuestions = ["Sprinkler clearance required under the roof?", "Postal code, for the seismic study?"];
  if (!clearHeightIn) openQuestions.unshift("Clear height of the building?");
  if (!aisle) openQuestions.push("Aisle width and lift truck?");
  if (levels) assumptions.push(`The ${levels} storage levels asked count the floor.`);
  else if (!clearHeightIn) assumptions.push("3 beam levels, as neither a height nor a number of levels is known.");
  return {
    site: { clearHeightIn: clearHeightIn || undefined },
    skus,
    requirements: {
      palletPositions: target,
      beamLevels: levels ? Math.max(1, Math.round(levels) - 1) : undefined,
      floorPallets: true,
      aisleIn: aisle ? Math.round(aisle * METRE_IN) : undefined,
      system: "selective",
    },
    assumptions,
    openQuestions,
  };
}

export type Design = { proposal: DesignProposal; report: EngineeringReport } | { proposal: null; report: EngineeringReport };

/** The Designer tries the highest layout first, two pallets per level before three or one; Engineering refuses a layout
 *  with anything wrong. The first accepted is the proposal. */
export function designFromBrief(brief: ClientBrief, current: Record<string, unknown> = {}): Design {
  const site = brief.site;
  const most = brief.requirements.beamLevels ?? (site.clearHeightIn ? 10 : 3);
  const start = {
    ...current,
    skuIds: brief.skus.map((k) => k.id),
    levelOpen: [],
    floorLoad: brief.requirements.floorPallets ?? true,
    frameH: "auto",
    frameD: "auto",
    beamLen: "auto",
    beamSize: "auto",
    tie: "auto",
    ...(brief.requirements.aisleIn ? { aisle: brief.requirements.aisleIn } : {}),
  };
  let refused: EngineeringReport = { verdict: "fail", checks: [], requiredChanges: [] };
  for (let levels = Math.min(10, most); levels >= 1; levels--)
    for (const pallets of [2, 3, 1]) {
      const config = evaluate({ ...start, levels, pallets }, brief.skus, site).config;
      const report = reviewConfiguration(config, brief.skus, site);
      if (report.verdict === "fail") {
        refused = report;
        continue;
      }
      const { derived } = evaluate(config, brief.skus, site);
      const rationale = [
        `${levels} beam level(s), ${pallets} pallet(s) per level, ${Math.round(derived.beamLength)}" beams.`,
        `Frame ${derived.H}" high, top of load ${derived.topOfLoad.toFixed(0)}"${site.clearHeightIn ? ` under a ${site.clearHeightIn}" clear height` : ""}.`,
      ];
      if (derived.tie) rationale.push("Cross-aisle tie over the load: tall single row.");
      if (brief.requirements.palletPositions) {
        const perBay = pallets * (levels + (start.floorLoad ? 1 : 0));
        rationale.push(`${perBay} positions per bay: ${Math.ceil(brief.requirements.palletPositions / perBay)} bays for the ${brief.requirements.palletPositions} positions asked.`);
      }
      return { proposal: { config, rationale }, report };
    }
  return { proposal: null, report: refused };
}

export type Variant = { pallets: 1 | 2 | 3; levels: number; proposal: DesignProposal; report: EngineeringReport };

/** One draft for each width of bay that passes: one, two or three pallets per level, each as high as the building and
 *  the requirements allow. The widths that do not pass are left out. */
export function designVariants(brief: ClientBrief, current: Record<string, unknown> = {}): Variant[] {
  const site = brief.site,
    most = brief.requirements.beamLevels ?? (site.clearHeightIn ? 10 : 3);
  const start = {
    ...current,
    skuIds: brief.skus.map((k) => k.id),
    levelOpen: [],
    floorLoad: brief.requirements.floorPallets ?? true,
    frameH: "auto",
    frameD: "auto",
    beamLen: "auto",
    beamSize: "auto",
    tie: "auto",
    ...(brief.requirements.aisleIn ? { aisle: brief.requirements.aisleIn } : {}),
  };
  const out: Variant[] = [];
  for (const pallets of [2, 1, 3] as const)
    for (let levels = Math.min(10, most); levels >= 1; levels--) {
      const config = evaluate({ ...start, levels, pallets }, brief.skus, site).config,
        report = reviewConfiguration(config, brief.skus, site);
      if (report.verdict === "fail") continue;
      const { derived } = evaluate(config, brief.skus, site),
        rationale = [
          `${levels} beam level(s), ${pallets} pallet(s) per level, ${Math.round(derived.beamLength)}" beams.`,
          `Frame ${derived.H}" high, top of load ${derived.topOfLoad.toFixed(0)}"${site.clearHeightIn ? ` under a ${site.clearHeightIn}" clear height` : ""}.`,
        ];
      if (brief.requirements.palletPositions) {
        const perBay = pallets * (levels + (start.floorLoad ? 1 : 0));
        rationale.push(`${perBay} positions per bay: ${Math.ceil(brief.requirements.palletPositions / perBay)} bays for the ${brief.requirements.palletPositions} positions asked.`);
      }
      out.push({ pallets, levels, proposal: { config, rationale }, report });
      break;
    }
  return out;
}
