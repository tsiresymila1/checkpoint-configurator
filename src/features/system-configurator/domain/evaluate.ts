// @ts-nocheck
/** One configuration and its products in, everything worked out: the single entry of the screen, the tests and the agents. */
import { buildBOM } from "./bom.ts";
import { migrate, normalize } from "./config.ts";
import { derivedModel } from "./derived-model.ts";
import { derive, posPerLevel } from "./geometry.ts";
import { buildChecks } from "../engineering/checks.ts";

export function computeSummary(S, D) {
  const positions =
    [...Array(D.B + 1).keys()].reduce((a, i) => a + posPerLevel(S, D, i), 0) *
    D.rows;
  const bayLoad = [...Array(D.B + 1).keys()].reduce(
    (a, i) => a + posPerLevel(S, D, i) * (D.skusAt(i)?.[0]?.wt ?? D.wtMax),
    0,
  );
  return {
    positions,
    bayLoad,
    stat: `${D.length.toFixed(0)}" L × ${D.width.toFixed(0)}" D × ${D.H}" H`,
  };
}


/** For a configuration already cleaned (the screen cleans it first, to record the undo step). */
export function evaluateNormalized(S, SKUS, site = {}) {
  const D = derive(S, SKUS);
  const bom = buildBOM(S, D);
  return { D, bom, checks: buildChecks(S, D, site), summary: computeSummary(S, D) };
}

/** The bill of materials of several identical bays side by side: they share the frames between them. */
export function bomForRun(config, skus, bays = 1) {
  const S = migrate(config);
  const list = structuredClone(skus || []);
  normalize(S, list);
  S.bays = bays;
  // a configuration with a tunnel has it in each of its bays
  if (S.tunnelBays.length) S.tunnelBays = [...Array(bays).keys()];
  return buildBOM(S, derive(S, list));
}

/** A configuration as saved or proposed, with its products and what is known of the building. Nothing given is changed. */
export function evaluate(config, skus, site = {}) {
  const S = migrate(config);
  const list = structuredClone(skus || []);
  normalize(S, list);
  const { D, bom, checks, summary } = evaluateNormalized(S, list, site);
  return { config: S, derived: derivedModel(S, D), bom, checks, summary };
}
