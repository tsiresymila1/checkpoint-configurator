// Pure helpers for GeoView's radius search and route planning (no browser, no map).
export type LatLng = { lat: number; lng: number };

/** A visit on the route: a CRM record with its coordinates. */
export type Stop = LatLng & { key: string; name: string; address: string };
export type Start = LatLng & { label: string };
export type RouteLeg = { distance_m: number; duration_s: number };
export type RouteAnswer = {
  order: number[];
  distance_m: number;
  duration_s: number;
  legs: RouteLeg[];
  path: [number, number][];
};

const EARTH_KM = 6371.0088;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * The address, then simpler versions when it is not found: without the street, then only its last three
 * parts (usually state or province, postal code and country). The second item says if the point is only
 * approximate.
 */
export function addressVariants(address: string): { text: string; approximate: boolean }[] {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  const all = [{ text: address.replace(/\s+/g, " ").trim(), approximate: false }];
  if (parts.length >= 3) all.push({ text: parts.slice(1).join(", "), approximate: true });
  if (parts.length >= 4) all.push({ text: parts.slice(-3).join(", "), approximate: true });
  return all.filter(
    (v, i) => all.findIndex((o) => o.text.toLowerCase() === v.text.toLowerCase()) === i,
  );
}

/** Straight-line distance between two points, in kilometres. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat),
    dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The items within `radiusKm` of the centre, nearest first, each with its distance. */
export function within<T extends LatLng>(
  items: T[],
  center: LatLng,
  radiusKm: number,
): (T & { km: number })[] {
  return items
    .map((item) => ({ ...item, km: haversineKm(center, item) }))
    .filter((item) => item.km <= radiusKm)
    .sort((a, b) => a.km - b.km);
}

export function formatDistance(meters: number): string {
  return meters < 1000
    ? `${Math.round(meters)} m`
    : `${(meters / 1000).toFixed(meters < 100000 ? 1 : 0)} km`;
}

const PLACEHOLDER = /^(tbd|tba|n\/?a|none|unknown|\?+|-+|x{2,})$/i;

/** A CRM address filled with placeholders ("TBD, TBD, ON, TBD, Canada"): it names no place, so it is not
 * looked up (the province and country alone would only put the record in the middle of nowhere). */
export function isPlaceholderAddress(address: string): boolean {
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.filter((part) => PLACEHOLDER.test(part)).length >= 2;
}

export function formatKm(km: number): string {
  return formatDistance(km * 1000);
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60),
    rest = minutes % 60;
  return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`;
}

/** The travel order: the points sent to the route service, put in the order it chose. */
export function inOrder<T>(sent: T[], order: number[]): T[] {
  return order.map((index) => sent[index]).filter((item) => item !== undefined);
}

// Google Maps' link takes an origin, a destination and at most 9 stops in between.
const GOOGLE_MAX_POINTS = 11;

/** A Google Maps directions link for the points in travel order (and how many fit in it). */
export function googleDirections(
  points: LatLng[],
  roundtrip: boolean,
): { url: string; used: number } {
  const way = roundtrip ? [...points, points[0]] : points;
  const used = way.slice(0, GOOGLE_MAX_POINTS);
  const at = (p: LatLng) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const params = new URLSearchParams({
    api: "1",
    travelmode: "driving",
    origin: at(used[0]),
    destination: at(used[used.length - 1]),
  });
  if (used.length > 2) params.set("waypoints", used.slice(1, -1).map(at).join("|"));
  return {
    url: `https://www.google.com/maps/dir/?${params.toString()}`,
    used: used.length,
  };
}

/** A CSV cell: quoted, and made harmless when a spreadsheet would read it as a formula. */
function cell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function routeCsv(
  rows: { name: string; address: string; km?: string; minutes?: number }[],
): string {
  const head = ["Stop", "Name", "Address", "Distance from previous", "Minutes from previous"];
  const lines = rows.map((row, i) =>
    [i + 1, row.name, row.address, row.km ?? "", row.minutes ?? ""].map(cell).join(","),
  );
  return [head.map(cell).join(","), ...lines].join("\r\n");
}
