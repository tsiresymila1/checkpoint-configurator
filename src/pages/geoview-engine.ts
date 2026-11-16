import type { CrmRecord, Place } from "./geoview-types";
import type { Hit, Resolver } from "./geoview-geocode";

/** A point on the map: `precision` is "area" when the address was only found approximately. */
export type Point = { lat: number; lng: number; precision?: "address" | "area" };

/** What a map engine (Leaflet + OpenStreetMap, or Google Maps) tells the page. */
export type EngineEvents = {
  selectRecord(record: CrmRecord, at: Point): void;
  selectPlace(place: Place): void;
  placesNote(text: string): void;
  error(text: string): void;
  /** The next click on the map, asked for by `setPicking(true)`. */
  pick(at: { lat: number; lng: number }): void;
};

export type MapRoute = {
  stops: { lat: number; lng: number; label: string }[];
  path: [number, number][];
};
export type MapArea = { lat: number; lng: number; km: number };

/** Both maps do the same job for the page, so the page does not care which one is behind it. */
export interface Engine {
  destroy(): void;
  clearRecords(): void;
  addRecord(record: CrmRecord, at: Point): void;
  fit(points: [number, number][]): void;
  showPlace(hit: Hit): void;
  /** Finds an address in the browser (Google Maps only): fast, and no one-a-second limit. */
  geocode?: Resolver;
  /** OpenStreetMap places layer (restaurants, hotels...). Google shows its own places natively. */
  setCategory(id: string | null): void;
  setDark(dark: boolean): void;
  /** A circle around a point (radius search), or none. */
  setArea(area: MapArea | null): void;
  /** While on, the next click on the map is sent to `events.pick` instead of opening a record. */
  setPicking(on: boolean): void;
  /** The planned route: numbered stops joined by the road path, or none. */
  showRoute(route: MapRoute | null): void;
}

export const CATEGORIES = [
  { id: "restaurant", label: "Restaurants" },
  { id: "cafe", label: "Cafés" },
  { id: "bar", label: "Bars" },
  { id: "hotel", label: "Hotels" },
  { id: "fuel", label: "Fuel & charging" },
  { id: "warehouse", label: "Warehouses" },
  { id: "shop", label: "Shops" },
  { id: "bank", label: "Banks" },
  { id: "health", label: "Health" },
];

export function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
}

export const recordLabel = (record: CrmRecord) =>
  `<strong>${escapeHtml(record.name)}</strong><br>${escapeHtml(record.address)}`;
