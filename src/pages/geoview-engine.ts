import type { CrmRecord, Place } from "./geoview-types";
import type { Hit } from "./geoview-geocode";

/** What a map engine (Leaflet + OpenStreetMap, or Google Maps) tells the page. */
export type EngineEvents = {
  selectRecord(record: CrmRecord, at: { lat: number; lng: number }): void;
  selectPlace(place: Place): void;
  placesNote(text: string): void;
  error(text: string): void;
};

/** Both maps do the same job for the page, so the page does not care which one is behind it. */
export interface Engine {
  destroy(): void;
  clearRecords(): void;
  addRecord(record: CrmRecord, at: { lat: number; lng: number }): void;
  fit(points: [number, number][]): void;
  showPlace(hit: Hit): void;
  /** OpenStreetMap places layer (restaurants, hotels...). Google shows its own places natively. */
  setCategory(id: string | null): void;
  setDark(dark: boolean): void;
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
