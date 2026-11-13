// Address search through the server, which asks OpenStreetMap's Nominatim (one request a second at most,
// no search-as-you-type). Requests go one at a time, and a found address is remembered in this browser
// so the same address is never asked twice.
import { api } from "@/api";

const STORE = "geoview-geocode-v1";
const MAX_STORED = 600;

export type Hit = { lat: number; lng: number; label: string };

const asked = new Map<string, Hit | null>();
let stored: Record<string, Hit> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function store(): Record<string, Hit> {
  if (stored) return stored;
  try {
    stored = JSON.parse(localStorage.getItem(STORE) || "{}");
  } catch {
    stored = {};
  }
  return stored!;
}

function remember(key: string, hit: Hit) {
  const all = store();
  all[key] = hit;
  const keys = Object.keys(all);
  if (keys.length > MAX_STORED)
    for (const old of keys.slice(0, keys.length - MAX_STORED)) delete all[old];
  try {
    localStorage.setItem(STORE, JSON.stringify(all));
  } catch {
    // Private mode or a full store: the answer is still kept for this visit.
  }
}

const normalize = (text: string) =>
  text.replace(/\s+/g, " ").trim().toLowerCase();

async function search(query: string, limit: number): Promise<Hit[]> {
  // The server asks OpenStreetMap (identified, one request a second) and keeps the answers.
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  return api<Hit[]>(`/geo/search?${params}`);
}

/** One request at a time: the server spaces them out for the address service. */
function queued<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    return task();
  });
  queue = run.catch(() => undefined);
  return run;
}

/** The place an address points to, or null when it cannot be found. Answers come from this browser's
 * memory first. */
export async function geocodeAddress(address: string): Promise<Hit | null> {
  const key = normalize(address);
  if (!key) return null;
  const known = store()[key];
  if (known) return known;
  if (asked.has(key)) return asked.get(key)!;
  const hit = (await queued(() => search(address, 1)))[0] ?? null;
  asked.set(key, hit);
  if (hit) remember(key, hit);
  return hit;
}

/** Up to five places for a typed search (sent when the user validates, never while typing). */
export function findPlaces(query: string): Promise<Hit[]> {
  return queued(() => search(query, 5));
}

/** How many of these addresses still need a request (the others are already known here). */
export function unknownAddresses(addresses: string[]): number {
  const known = store();
  return addresses.filter((a) => {
    const key = normalize(a);
    return key && !known[key] && !asked.has(key);
  }).length;
}
