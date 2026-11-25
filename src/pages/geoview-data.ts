import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/api";
import { dealStatus } from "./geoview-status";
import type { CrmRecord, Module } from "./geoview-types";

/** Every record of a module, read once by the server and kept there (see backend geoview_all). */
export type AllRecords = {
  status: "idle" | "loading" | "ready" | "error";
  /** How many records the server has read so far. */
  loaded: number;
  items: CrmRecord[];
  error: string;
  /** True when the CRM tool could not reach some records. */
  truncated: boolean;
};

const idle: AllRecords = { status: "idle", loaded: 0, items: [], error: "", truncated: false };

type Answer = {
  status: "loading" | "ready" | "error";
  loaded: number;
  /** While loading: the records after the first `since` ones asked for. */
  offset?: number;
  items?: CrmRecord[];
  truncated?: boolean;
  error?: string;
  refreshing?: boolean;
};

function same(a: CrmRecord[], b: CrmRecord[]) {
  return (
    a.length === b.length &&
    a.every((r, i) => r.id === b[i].id && r.name === b[i].name && r.address === b[i].address && r.stage === b[i].stage)
  );
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      resolve();
    });
  });

/**
 * Reads a whole module from the server, which loads it in the background: this asks again until it is
 * ready, and tells the progress meanwhile. `reload` makes the server read the CRM again.
 */
export function useAllRecords(module: Module, enabled: boolean): [AllRecords, () => void] {
  const [state, setState] = useState<AllRecords>(idle),
    [round, setRound] = useState(0),
    fresh = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setState(idle);
      return;
    }
    const control = new AbortController();
    const asked = fresh.current;
    fresh.current = false;
    setState({ ...idle, status: "loading" });
    void (async () => {
      let again = asked;
      // How many records of the read in progress are already here: the server only sends the following ones.
      let have = 0;
      while (!control.signal.aborted) {
        try {
          const params = new URLSearchParams({ module, since: String(have) });
          if (again) params.set("fresh", "true");
          again = false;
          const answer = await api<Answer>(`/projects/sources/zoho/geoview/all?${params}`, {
            signal: control.signal,
          });
          if (control.signal.aborted) return;
          if (answer.status === "error") {
            setState({ ...idle, status: "error", error: answer.error ?? "" });
            return;
          }
          if (answer.status === "loading") {
            const fresher = answer.items ?? [];
            if (answer.offset === have) {
              have += fresher.length;
              // The list fills up while the rest is read.
              setState((now) => ({
                ...now,
                status: "loading",
                loaded: answer.loaded,
                items: fresher.length ? [...now.items, ...fresher] : now.items,
              }));
            } else {
              // Another read took over: start again from the first record.
              have = 0;
              setState({ ...idle, status: "loading", loaded: answer.loaded });
            }
            await pause(1500, control.signal);
            continue;
          }
          have = 0;
          const items = answer.items ?? [];
          setState((now) => ({
            status: "ready",
            loaded: answer.loaded,
            // The same records again (a newer read of an unchanged CRM): keep the list, so the map is not redrawn.
            items: same(now.items, items) ? now.items : items,
            error: answer.error ?? "",
            truncated: !!answer.truncated,
          }));
          // An older answer is served while a newer one is read: ask again later for the new one.
          if (!answer.refreshing) return;
          await pause(6000, control.signal);
        } catch (e) {
          if (!control.signal.aborted)
            setState({ ...idle, status: "error", error: (e as Error).message });
          return;
        }
      }
    })();
    return () => control.abort();
  }, [module, enabled, round]);

  const reload = useCallback(() => {
    fresh.current = true;
    setRound((n) => n + 1);
  }, []);
  return [state, reload];
}

export type Filters = {
  /** Typed: the name, the deal number or the account name. */
  search: string;
  location: string;
  account: string;
  /** Ticked: a record matches when it has one of the ticked values (nothing ticked = no filter). */
  statuses: string[];
  stages: string[];
  owners: string[];
  pipelines: string[];
  account_types: string[];
  industries: string[];
  storage_types: string[];
  amount_min: string;
  amount_max: string;
  closing_from: string;
  closing_to: string;
  priced: "" | "yes" | "no";
  address: "" | "with" | "without";
};

export const noFilters: Filters = {
  search: "",
  location: "",
  account: "",
  statuses: [],
  stages: [],
  owners: [],
  pipelines: [],
  account_types: [],
  industries: [],
  storage_types: [],
  amount_min: "",
  amount_max: "",
  closing_from: "",
  closing_to: "",
  priced: "",
  address: "",
};

const lower = (value: string) => value.toLocaleLowerCase();

/** How many filters are set (the search box is not counted: it is always in sight). */
export function activeFilters(filters: Filters): number {
  const { search: _search, ...rest } = filters;
  return Object.values(rest).filter((v) => (Array.isArray(v) ? v.length > 0 : v !== "")).length;
}

/** The different values of a field among the records, most common first, with how many records have each. */
export function distinct(records: CrmRecord[], pick: (record: CrmRecord) => string): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const record of records) {
    const value = pick(record)?.trim();
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** The records that match every filter that is set (a ticked list matches any of its values). */
export function filterRecords(records: CrmRecord[], filters: Filters): CrmRecord[] {
  const search = lower(filters.search.trim()),
    location = lower(filters.location.trim()),
    account = lower(filters.account.trim()),
    min = filters.amount_min.trim() === "" ? null : Number(filters.amount_min),
    max = filters.amount_max.trim() === "" ? null : Number(filters.amount_max);
  const any = (list: string[], value: string) => list.length === 0 || list.includes(value);
  const day = (value?: string) => (value ?? "").slice(0, 10);
  const hasAmount = (r: CrmRecord) => Number(r.amount) > 0;
  return records.filter((r) => {
    if (
      search &&
      !(lower(r.name).includes(search) || lower(r.deal_number).includes(search) || lower(r.account_name).includes(search))
    )
      return false;
    if (location && !lower(`${r.address} ${r.city} ${r.state} ${r.country}`).includes(location)) return false;
    if (account && !lower(r.account_name).includes(account)) return false;
    if (!any(filters.statuses, dealStatus(r.stage).key)) return false;
    if (!any(filters.stages, r.stage) || !any(filters.owners, r.owner) || !any(filters.pipelines, r.pipeline)) return false;
    if (!any(filters.account_types, r.account_type) || !any(filters.industries, r.industry)) return false;
    if (!any(filters.storage_types, r.storage_type)) return false;
    if (min !== null && !(Number(r.amount) >= min)) return false;
    if (max !== null && !(hasAmount(r) && Number(r.amount) <= max)) return false;
    if (filters.priced === "yes" && !hasAmount(r)) return false;
    if (filters.priced === "no" && hasAmount(r)) return false;
    if (filters.closing_from && !(day(r.closing_date) >= filters.closing_from)) return false;
    if (filters.closing_to && !(day(r.closing_date) !== "" && day(r.closing_date) <= filters.closing_to)) return false;
    if (filters.address === "with" && !r.address) return false;
    if (filters.address === "without" && r.address) return false;
    return true;
  });
}

/** The deal numbers of each account (the accounts list shows them), from every deal read. */
export function dealNumbersByAccount(deals: CrmRecord[]): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  const add = (key: string, number: string) => {
    if (!key || !number) return;
    found.set(key, (found.get(key) ?? new Set()).add(number));
  };
  for (const deal of deals) {
    add(`id:${deal.account_id}`, deal.deal_number);
    add(`name:${lower(deal.account_name.trim())}`, deal.deal_number);
  }
  return new Map([...found].map(([key, numbers]) => [key, [...numbers]]));
}
