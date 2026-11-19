// Where addresses are. The server keeps every answer for everybody (database), so an address is asked to
// a map service once. This browser also remembers answers, so a page of records is placed at once the
// second time. Unknown addresses are looked up by the server in OpenStreetMap's address service (one a
// second, with simpler versions of the address when the whole one is not found), or by the browser
// itself with Google Maps when a key is set (fast), and the answers are sent back to the server.
import { api, json } from "@/api";

const STORE = "geoview-geocode-v2";
const MAX_STORED = 3000;
const BATCH = 10;
const GOOGLE_PARALLEL = 4;
const RETRIES = 4;

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      window.clearTimeout(timer);
      resolve();
    });
  });

export type Precision = "address" | "area";
export type Hit = {
  lat: number;
  lng: number;
  label: string;
  /** "area" when only a simpler version of the address (no street) was found: the point is approximate. */
  precision?: Precision;
};
/** Looks an address up in the browser (Google Maps). Null = not found. */
export type Resolver = (address: string) => Promise<Hit | null>;

type Answer = {
  results: Record<string, Hit | null>;
  pending: string[];
  error: string;
};

let stored: Record<string, Hit> | null = null;
let queue: Promise<unknown> = Promise.resolve();

const normalize = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

function store(): Record<string, Hit> {
  if (stored) return stored;
  try {
    stored = JSON.parse(localStorage.getItem(STORE) || "{}");
  } catch {
    stored = {};
  }
  return stored!;
}

function remember(address: string, hit: Hit) {
  const all = store();
  all[normalize(address)] = hit;
  const keys = Object.keys(all);
  if (keys.length > MAX_STORED)
    for (const old of keys.slice(0, keys.length - MAX_STORED)) delete all[old];
  try {
    localStorage.setItem(STORE, JSON.stringify(all));
  } catch {
    // Private mode or a full store: the answer is still kept for this visit.
  }
}

/** How many of these addresses are not yet known to this browser (the server may still know them). */
export function unknownAddresses(addresses: string[]): number {
  const known = store();
  return new Set(addresses.map(normalize).filter((key) => key && !known[key])).size;
}

export type GeocodeResult = {
  /** Addresses that no service could find. */
  notFound: string[];
  /** Addresses left undone (stopped, or the address service was busy). */
  undone: string[];
  error: string;
};

/**
 * Locates many addresses. `onHit` is called as each one is found (several records can share an address),
 * `onProgress` after each batch. Stops quietly when `signal` is aborted.
 */
export async function geocodeMany(
  addresses: string[],
  options: {
    external?: Resolver;
    signal?: AbortSignal;
    onHit: (address: string, hit: Hit) => void;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<GeocodeResult> {
  const { external, signal, onHit, onProgress } = options;
  // One entry per distinct address, whatever its spelling.
  const groups = new Map<string, string[]>();
  for (const address of addresses) {
    const key = normalize(address);
    if (key.length >= 3) groups.set(key, [...(groups.get(key) ?? []), address]);
  }
  const total = groups.size;
  const known = store();
  const notFound: string[] = [];
  let todo: string[] = [];
  let done = 0;
  const deliver = (key: string, hit: Hit) => {
    for (const address of groups.get(key) ?? []) onHit(address, hit);
  };
  for (const key of groups.keys()) {
    if (known[key]) {
      deliver(key, known[key]);
      done += 1;
    } else todo.push(key);
  }
  onProgress?.(done, total);
  let error = "",
    failures = 0;
  while (todo.length && !signal?.aborted) {
    const before = done;
    const batch = todo.slice(0, BATCH);
    todo = todo.slice(BATCH);
    const body = batch.map((key) => groups.get(key)![0]);
    let answer: Answer;
    try {
      answer = await api<Answer>(
        "/geo/geocode",
        json({ addresses: body, resolve: !external }),
      );
    } catch (e) {
      error = (e as Error).message;
      todo = [...batch, ...todo];
      if (++failures > RETRIES || signal?.aborted) break;
      await pause(failures * 4000, signal);
      error = "";
      continue;
    }
    const byAddress = new Map(batch.map((key, i) => [body[i], key]));
    for (const [address, hit] of Object.entries(answer.results)) {
      const key = byAddress.get(address) ?? normalize(address);
      done += 1;
      if (hit) {
        remember(address, hit);
        deliver(key, hit);
      } else notFound.push(address);
    }
    let left = answer.pending
      .map((address) => byAddress.get(address) ?? normalize(address))
      .filter((key) => groups.has(key));
    if (external && left.length && !signal?.aborted) {
      // The browser resolves what the server does not know, a few at a time, then shares the answers.
      const found: { address: string; hit: Hit | null }[] = [];
      for (let i = 0; i < left.length && !signal?.aborted; i += GOOGLE_PARALLEL) {
        const part = left.slice(i, i + GOOGLE_PARALLEL);
        const outcomes = await Promise.all(
          part.map(async (key) => {
            const address = groups.get(key)![0];
            try {
              return { address, key, hit: await external(address) };
            } catch (e) {
              error = (e as Error).message;
              return null;
            }
          }),
        );
        for (const outcome of outcomes) {
          if (!outcome) continue;
          done += 1;
          found.push({ address: outcome.address, hit: outcome.hit });
          if (outcome.hit) {
            remember(outcome.address, outcome.hit);
            deliver(outcome.key, outcome.hit);
          } else notFound.push(outcome.address);
        }
        onProgress?.(done, total);
        if (error) break;
      }
      if (found.length)
        void api(
          "/geo/geocode/store",
          json({
            items: found.map(({ address, hit }) => ({
              address,
              lat: hit?.lat ?? null,
              lng: hit?.lng ?? null,
              label: hit?.label ?? "",
              precision: hit?.precision ?? "address",
            })),
          }),
        ).catch(() => undefined);
      left = [];
    }
    // What the server could not do in time goes back first in line.
    if (left.length) todo = [...left, ...todo];
    if (answer.error) error = answer.error;
    if (done === before && !error)
      error = "The address service did not answer. Try again in a minute.";
    onProgress?.(done, total);
    if (!error) {
      failures = 0;
    } else if (++failures > RETRIES || signal?.aborted) {
      break;
    } else {
      // A busy or unreachable address service is often back a few seconds later: wait, then go on.
      await pause(failures * 4000, signal);
      error = "";
    }
  }
  const undone = todo.map((key) => groups.get(key)![0]);
  return { notFound, undone, error };
}

/** One request at a time: the server spaces them out for the address service. */
function queued<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task);
  queue = run.catch(() => undefined);
  return run;
}

/** Up to five places for a typed search (sent when the user validates, never while typing). */
export function findPlaces(query: string): Promise<Hit[]> {
  return queued(() => {
    const params = new URLSearchParams({ q: query, limit: "5" });
    return api<Hit[]>(`/geo/search?${params}`);
  });
}

const LOOKUP_CHUNK = 500;
const POLL_MS = 5000;
const POLL_WINDOW = 300;
const SECONDS_PER_ADDRESS = 1.3;

export type LocateOptions = {
  /** An address whose place is known. */
  onHit: (address: string, hit: Hit) => void;
  /** Addresses that no service could find. */
  onMissing: (addresses: string[]) => void;
  /** Called with how many addresses are still being located by the server, and a rough time left in minutes. */
  onProgress: (left: number, minutes: number) => void;
  /** Called once what the server already knew has been delivered (the rest comes as it is located). */
  onKnown?: () => void;
  signal?: AbortSignal;
};

/**
 * Locates a long list of addresses (the whole CRM): what the server already knows comes at once; the
 * rest is queued on the server, which locates it in the background (about one a second, whether or not
 * this page stays open), and is asked for again until all are done. Returns an error message, or "".
 */
export async function locateMany(addresses: string[], options: LocateOptions): Promise<string> {
  const { onHit, onMissing, onProgress, onKnown, signal } = options;
  const unique = [...new Map(addresses.map((a) => [normalize(a), a.trim()])).values()].filter(
    (a) => normalize(a).length >= 3,
  );
  const missing: string[] = [];
  let unknown: string[] = [];
  const ask = async (list: string[]) => {
    const answer = await api<{ results: Record<string, Hit | null>; queued: number }>(
      "/geo/geocode/lookup",
      json({ addresses: list }),
    );
    const left: string[] = [];
    for (const address of list) {
      if (!(address in answer.results)) left.push(address);
      else if (answer.results[address]) onHit(address, answer.results[address]!);
      else missing.push(address);
    }
    return { left, queued: answer.queued };
  };
  try {
    for (let i = 0; i < unique.length && !signal?.aborted; i += LOOKUP_CHUNK)
      unknown.push(...(await ask(unique.slice(i, i + LOOKUP_CHUNK))).left);
    if (missing.length) onMissing(missing.splice(0));
    onKnown?.();
    if (!unknown.length || signal?.aborted) return "";
    let requeued = 0,
      quiet = 0;
    const queue = async () => {
      for (let i = 0; i < unknown.length; i += 6000)
        await api("/geo/geocode/queue", json({ addresses: unknown.slice(i, i + 6000) }));
    };
    await queue();
    onProgress(unknown.length, Math.ceil((unknown.length * SECONDS_PER_ADDRESS) / 60));
    while (unknown.length && !signal?.aborted) {
      await pause(POLL_MS, signal);
      if (signal?.aborted) break;
      const window = unknown.slice(0, POLL_WINDOW);
      const { left, queued } = await ask(window);
      const done = window.length - left.length;
      if (missing.length) onMissing(missing.splice(0));
      if (done) {
        const gone = new Set(window.filter((a) => !left.includes(a)));
        unknown = unknown.filter((a) => !gone.has(a));
        quiet = 0;
      } else quiet += 1;
      onProgress(unknown.length, Math.ceil((unknown.length * SECONDS_PER_ADDRESS) / 60));
      // The server's queue is empty yet some are still unknown: it gave up on them (service busy), ask again.
      if (!done && !queued && ++requeued > 3) return "The address service did not answer for some addresses. Reload to try again.";
      if (!done && !queued) await queue();
      if (quiet > 120) return "The address service stopped answering. Reload to try again.";
    }
    return "";
  } catch (e) {
    return signal?.aborted ? "" : (e as Error).message;
  }
}
