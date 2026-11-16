import { api, json } from "@/api";
import type { LatLng } from "./geoview-geo";

export type Visit = {
  id: string;
  owner: string;
  mine: boolean;
  record_key: string;
  module: "Accounts" | "Deals" | "Vendors";
  record_name: string;
  address: string;
  lat: number | null;
  lng: number | null;
  status: "planned" | "done";
  planned_for: string;
  route_id: string | null;
  outcome: string;
  note: string;
  checked_in_at: number | null;
  updated_at: number;
};

export type VisitInput = {
  record_key: string;
  module: Visit["module"];
  record_name: string;
  address: string;
  lat?: number;
  lng?: number;
  planned_for?: string;
  route_id?: string;
  status?: "planned" | "done";
  outcome?: string;
  note?: string;
  check_in?: LatLng;
};

export const OUTCOMES = [
  { value: "", label: "No outcome" },
  { value: "visited", label: "Visited" },
  { value: "no_answer", label: "No answer" },
  { value: "follow_up", label: "Follow-up needed" },
  { value: "not_interested", label: "Not interested" },
];
export const outcomeLabel = (value: string) =>
  OUTCOMES.find((o) => o.value === value)?.label ?? value;

/** A stop's key is "<module>-<CRM record id>". */
export function moduleOf(key: string): Visit["module"] {
  const module = key.split("-")[0];
  return module === "Deals" || module === "Vendors" ? module : "Accounts";
}

export const listVisits = (params: Record<string, string> = {}) =>
  api<Visit[]>(`/geo/visits?${new URLSearchParams(params)}`);
export const createVisits = (items: VisitInput[]) =>
  api<Visit[]>("/geo/visits", json({ items }));
export const patchVisit = (
  id: string,
  body: Partial<Pick<Visit, "status" | "outcome" | "note" | "planned_for">> & {
    check_in?: LatLng;
  },
) => api<Visit>(`/geo/visits/${id}`, json(body, "PATCH"));
export const deleteVisit = (id: string) =>
  api<void>(`/geo/visits/${id}`, { method: "DELETE" });

/** Where the browser is, or null when it cannot say (no permission, no support, too slow). */
export function getPosition(): Promise<LatLng | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { timeout: 8000, maximumAge: 60000 },
    );
  });
}

const when = (seconds: number | null) =>
  seconds ? new Date(seconds * 1000).toLocaleString() : "";

/** A visit as a short text to paste into a Zoho note (GeoView cannot write to Zoho itself). */
export function visitText(visit: Visit): string {
  return [
    `Visit ${visit.status === "done" ? when(visit.checked_in_at) : `planned for ${visit.planned_for || "?"}`}` +
      (visit.outcome ? ` · ${outcomeLabel(visit.outcome)}` : ""),
    `${visit.record_name}${visit.address ? ` — ${visit.address}` : ""}`,
    visit.note && `Note: ${visit.note}`,
    visit.owner && `By: ${visit.owner}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export const visitWhen = (visit: Visit) =>
  visit.status === "done"
    ? when(visit.checked_in_at || visit.updated_at)
    : visit.planned_for
      ? `Planned ${visit.planned_for}`
      : "Planned";
