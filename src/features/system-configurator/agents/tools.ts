/** The tools of the agents: plain functions over the domain, without screen or 3D. An agent reads what it may choose,
 *  evaluates, and proposes changes; a change that is not its decision or does not go with the rest is refused with the
 *  reason, never applied in silence. */
import { chosen } from "../domain/compatibility.ts";
import { evaluate } from "../domain/evaluate.ts";
import { describeFields } from "../domain/parameters.ts";
import { migrate, normalize } from "../domain/config.ts";
import { derive } from "../domain/geometry.ts";
import type { AgentRole, Change, EngineeringReport } from "./contracts.ts";

type Config = Record<string, unknown>;

/** Every parameter in the order it is decided, with its choices and why some are closed. */
export function listParameters(config: Config, skus: unknown[]) {
  const S = migrate(config);
  const list = structuredClone(skus);
  normalize(S, list);
  return describeFields(S, derive(S, list)).flatMap((group: any) =>
    group.fields
      .filter((f: any) => f.key && f.visible && f.type !== "info")
      .map((f: any) => ({
        key: f.key as string,
        label: f.label as string,
        owner: group.owner as AgentRole,
        value: f.value,
        choices: f.options?.map(([value, label, unavailable]: any[]) => ({ value, label, unavailable })),
      })),
  );
}

export function applyChanges(role: AgentRole, config: Config, skus: unknown[], changes: Change[]) {
  let next: Config = migrate(config);
  const rejected: (Change & { why: string })[] = [];
  // One at a time: a change can open or close the choices of the next one.
  for (const change of changes) {
    const field = listParameters(next, skus).find((f) => f.key === change.key);
    const choice = field?.choices?.find((c: any) => c.value === change.value);
    const why = !field
      ? "not a parameter that can be set here"
      : field.owner !== role
        ? `decided by the ${field.owner} agent`
        : choice?.unavailable
          ? choice.unavailable
          : "";
    if (why) rejected.push({ ...change, why });
    else {
      const set = { ...next, [change.key]: change.value };
      chosen(set, change.key, change.value);
      next = evaluate(set, skus).config;
    }
  }
  return { config: next, rejected };
}

/** The verdict of the current rules. Indicative: the engineering agent replaces the rules, not this contract. */
export function reviewConfiguration(config: Config, skus: unknown[], site?: { clearHeightIn?: number }): EngineeringReport {
  const { checks } = evaluate(config, skus, site);
  const verdict = checks.some((c: any) => c.s === "bad") ? "fail" : checks.some((c: any) => c.s === "warn") ? "needs_review" : "pass";
  return { verdict, checks, requiredChanges: [] };
}
