import { CRITERIA } from "./criteria.ts";
import { formatFeet } from "../units.ts";
import type { Answers } from "./engine.ts";

const short = (text: string) => text.split(" (")[0].split(" — ")[0];
const option = (id: string, value: unknown) =>
  CRITERIA.find((c) => c.id === id)?.options?.find(([v]) => String(v) === String(value))?.[1] ?? "";
const figure = (value: unknown) => Number(value).toLocaleString("en-CA");

/** The answers in a few short phrases, for the bar that reminds the visitor what the shop is shown for. */
export function summarize(answers: Answers): string[] {
  const loads = [answers.hPallet && "pallets", answers.hCase && "cases", answers.hTote && "totes", answers.hEach && "units"].filter(Boolean);
  const lines: string[] = [];
  if (loads.length) lines.push(loads.join(", "));
  if (answers.hPallet) lines.push(`${figure(answers.pPos)} pallet positions`);
  if (answers.H) lines.push(`clear height ${formatFeet(Number(answers.H))}`);
  const automation = short(option("appetite", answers.appetite));
  if (automation) lines.push(`automation: ${automation.toLowerCase()}`);
  const capex = short(option("budget", answers.budget));
  if (capex) lines.push(`CAPEX: ${capex.toLowerCase()}`);
  return lines;
}
