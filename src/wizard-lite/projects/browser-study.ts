import { readSaved } from "../domain/saved";
import type { Saved } from "../domain/types";

/** Before the accounts, Lite kept one study in the browser: it can still join the projects of the account. */
const KEY = "warehouse-wizard-lite";
export function browserStudy(): Saved | undefined {
  try { return readSaved(JSON.parse(localStorage.getItem(KEY) || "null")); } catch { return undefined; }
}
export function forgetBrowserStudy() {
  try { for (const key of [KEY, `${KEY}-linked`]) localStorage.removeItem(key); } catch { /* Nothing was kept. */ }
}
