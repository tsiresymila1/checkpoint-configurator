import { CRITERIA } from "./fit/criteria";
import { startAnswers, type Answers } from "./fit/engine";
import { ANSWERS_STORE } from "./fit/presets";

/** The answers of the last visit, when they are still valid (every question known, nothing else). */
export function loadAnswers(): Answers {
  try {
    const saved = JSON.parse(localStorage.getItem(ANSWERS_STORE) ?? "null");
    if (saved && typeof saved === "object") {
      const known = Object.fromEntries(CRITERIA.filter((c) => c.id in saved && typeof saved[c.id] === typeof c.def).map((c) => [c.id, saved[c.id]]));
      return { ...startAnswers(), ...known };
    }
  } catch {
    /* no storage: start from the defaults */
  }
  return startAnswers();
}

export function saveAnswers(answers: Answers) {
  try {
    localStorage.setItem(ANSWERS_STORE, JSON.stringify(answers));
  } catch {
    /* the answers are just not remembered */
  }
}

/** How the visitor came into the shop: with one of their projects, with a demo operation, or without any. */
export type Entry = { mode: "project" | "demo" | "skip"; project?: string };
const ENTRY_STORE = "catalog.browse.entry.v1";

export function loadEntry(): Entry | null {
  try {
    const saved = JSON.parse(localStorage.getItem(ENTRY_STORE) ?? "null");
    if (saved && ["project", "demo", "skip"].includes(saved.mode)) return { mode: saved.mode, project: typeof saved.project === "string" ? saved.project : undefined };
  } catch {
    /* none */
  }
  return null;
}

export function saveEntry(entry: Entry | null) {
  try {
    if (entry) localStorage.setItem(ENTRY_STORE, JSON.stringify(entry));
    else localStorage.removeItem(ENTRY_STORE);
  } catch {
    /* asked again next time */
  }
}
