// Address search with OpenStreetMap's Nominatim. The public service asks for at most one request per
// second, no search-as-you-type and no bulk use: requests are queued one second apart, and a found
// address is remembered in this browser so the same address is never asked twice.
const ENDPOINT = "https://nominatim.openstreetmap.org/search";
export const GAP_MS = 1100;
const STORE = "geoview-geocode-v1";
const MAX_STORED = 600;

export type Hit = { lat: number; lng: number; label: string };

const asked = new Map<string, Hit | null>();
let stored: Record<string, Hit> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let lastCall = 0;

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
  const params = new URLSearchParams({
    format: "jsonv2",
    limit: String(limit),
    q: query,
  });
  const response = await fetch(`${ENDPOINT}?${params}`, {
    headers: { Accept: "application/json" },
  });
  if (response.status === 429)
    throw new Error("The address service is busy. Try again in a minute.");
  if (!response.ok) throw new Error("The address service could not answer.");
  const rows = (await response.json()) as {
    lat: string;
    lon: string;
    display_name: string;
  }[];
  return rows
    .map((row) => ({
      lat: Number(row.lat),
      lng: Number(row.lon),
      label: String(row.display_name || query),
    }))
    .filter((hit) => Number.isFinite(hit.lat) && Number.isFinite(hit.lng));
}

/** One request at a time, at least GAP_MS after the previous one. */
function queued<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastCall + GAP_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastCall = Date.now();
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
