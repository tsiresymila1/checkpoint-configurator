import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "@/api";
import type { Place } from "./geoview-types";
import {
  escapeHtml,
  recordLabel,
  type Engine,
  type EngineEvents,
  type MapArea,
  type MapRoute,
} from "./geoview-engine";

// The server fetches the tiles from OpenStreetMap, identifies itself and keeps them for a week.
export const OSM_TILES = "/api/geo/tiles/{z}/{x}/{y}.png";
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const PLACES_MIN_ZOOM = 13;
const MAX_PLACES = 80;
const SVG_MARKERS = 1000;

const recordStyle: L.CircleMarkerOptions = {
  radius: 8,
  color: "#ffffff",
  weight: 2,
  fillColor: "#168078",
  fillOpacity: 0.95,
};
const searchedStyle: L.CircleMarkerOptions = {
  radius: 9,
  color: "#ffffff",
  weight: 2,
  fillColor: "#2a78d6",
  fillOpacity: 0.95,
};
const placeStyle: L.CircleMarkerOptions = {
  radius: 6,
  color: "#ffffff",
  weight: 1.5,
  fillColor: "#8b5cc7",
  fillOpacity: 0.95,
};

/** CRM addresses, searched places and OpenStreetMap places on a Leaflet map. No key, no billing. */
export function createLeafletEngine(
  node: HTMLElement,
  { tileUrl, attribution }: { tileUrl: string; attribution: string },
  events: EngineEvents,
): Engine {
  const map = L.map(node, {
    center: [30, -30],
    zoom: 2,
    worldCopyJump: true,
    zoomControl: false,
  });
  L.control.zoom({ position: "bottomright" }).addTo(map);
  const tiles = L.tileLayer(tileUrl, { maxZoom: 19, attribution }).addTo(map);
  let failed = 0;
  tiles.on("tileerror", () => {
    failed += 1;
    if (failed === 4)
      events.error(
        "Map tiles could not be loaded. The map server may be refusing requests: try again later or set another tile provider (GEOVIEW_TILE_URL).",
      );
  });
  tiles.on("load", () => {
    if (failed < 4) failed = 0;
  });
  const records = L.layerGroup().addTo(map),
    searched = L.layerGroup().addTo(map),
    places = L.layerGroup().addTo(map),
    area = L.layerGroup().addTo(map),
    route = L.layerGroup().addTo(map);
  let picking = false;
  const picked = (e: L.LeafletMouseEvent) => {
    picking = false;
    map.getContainer().style.cursor = "";
    events.pick({ lat: e.latlng.lat, lng: e.latlng.lng });
  };
  // Padding that keeps what is shown out from under the panels.
  const clear = (): L.FitBoundsOptions => {
    const i = events.insets();
    return { paddingTopLeft: L.point(i.left, i.top), paddingBottomRight: L.point(i.right, i.bottom) };
  };
  // Leaflet scales the vector layers (the dots) with the map during a zoom animation, so a flight from the
  // whole world down to a street shows them hundreds of times too big until it ends. The map therefore
  // jumps to where it must go (the tiles fade in) instead of flying there.
  const resize = new ResizeObserver(() => map.invalidateSize());
  resize.observe(node);

  const dense = L.canvas({ padding: 0.5 });
  let drawn = 0;
  let category: string | null = null,
    timer = 0,
    ask = 0;
  async function loadPlaces() {
    const mine = ++ask;
    places.clearLayers();
    if (!category) return events.placesNote("");
    if (map.getZoom() < PLACES_MIN_ZOOM)
      return events.placesNote("Zoom in to a city to see places.");
    const b = map.getBounds(),
      id = category;
    events.placesNote("Loading places… this can take a few seconds.");
    try {
      const params = new URLSearchParams({
        category: id,
        south: String(b.getSouth()),
        north: String(b.getNorth()),
        west: String(b.getWest()),
        east: String(b.getEast()),
      });
      const found = await api<Place[]>(`/geo/places?${params}`);
      if (mine !== ask) return;
      for (const place of found) {
        const marker = L.circleMarker([place.lat, place.lng], placeStyle)
          .bindTooltip(
            `<strong>${escapeHtml(place.name)}</strong><br>${escapeHtml(place.category)}`,
            { direction: "top", offset: [0, -5], className: "geoview-tooltip" },
          )
          .on("click", () => {
            marker.closeTooltip();
            events.selectPlace(place);
          })
          .addTo(places);
      }
      events.placesNote(
        found.length
          ? `${found.length} place${found.length === 1 ? "" : "s"}${found.length >= MAX_PLACES ? " (zoom in for more)" : ""}`
          : "No place of this kind in the visible area.",
      );
    } catch (e) {
      if (mine === ask) events.placesNote((e as Error).message);
    }
  }
  map.on("moveend", () => {
    if (!category) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void loadPlaces(), 500);
  });

  return {
    destroy() {
      window.clearTimeout(timer);
      ask += 1;
      resize.disconnect();
      map.remove();
    },
    clearRecords() {
      records.clearLayers();
      drawn = 0;
    },
    addRecord(record, at) {
      // Thousands of SVG shapes make the map heavy: past a thousand, the markers are drawn on a canvas.
      const marker = L.circleMarker(
        [at.lat, at.lng],
        drawn++ >= SVG_MARKERS ? { ...recordStyle, renderer: dense } : recordStyle,
      )
        .bindTooltip(recordLabel(record), {
          direction: "top",
          offset: [0, -6],
          className: "geoview-tooltip",
        })
        .on("click", () => {
          if (picking) return; // the click is a pick on the map, not a record
          marker.closeTooltip();
          events.selectRecord(record, at);
        })
        .on("mouseover", () =>
          marker.setStyle({ radius: 10, fillColor: "#0e5d57" }),
        )
        .on("mouseout", () => marker.setStyle(recordStyle))
        .addTo(records);
    },
    fit(points) {
      map.fitBounds(L.latLngBounds(points).pad(0.2), { maxZoom: 13, animate: false, ...clear() });
    },
    showPlace(hit, onPick) {
      searched.clearLayers();
      const point = L.circleMarker([hit.lat, hit.lng], searchedStyle)
        .bindPopup(escapeHtml(hit.label))
        .addTo(searched)
        .openPopup();
      if (onPick) point.on("click", onPick);
      // Centre the place in the part of the map the panels leave free.
      const i = events.insets(),
        zoom = Math.max(map.getZoom(), 12),
        target = map
          .project([hit.lat, hit.lng], zoom)
          .subtract([(i.left - i.right) / 2, (i.top - i.bottom) / 2]);
      map.setView(map.unproject(target, zoom), zoom, { animate: false });
    },
    setCategory(id) {
      category = id;
      void loadPlaces();
    },
    setDark() {
      // The dark theme is done in CSS (inverted tiles): nothing to do here.
    },
    setArea(next: MapArea | null) {
      area.clearLayers();
      if (!next) return;
      const circle = L.circle([next.lat, next.lng], {
        radius: next.km * 1000,
        color: "#168078",
        weight: 1.5,
        fillColor: "#168078",
        fillOpacity: 0.07,
        interactive: false,
      }).addTo(area);
      L.circleMarker([next.lat, next.lng], {
        radius: 5,
        color: "#ffffff",
        weight: 2,
        fillColor: "#168078",
        fillOpacity: 1,
        interactive: false,
      }).addTo(area);
      map.fitBounds(circle.getBounds().pad(0.1), { animate: false, ...clear() });
    },
    setPicking(on: boolean) {
      map.off("click", picked);
      picking = on;
      map.getContainer().style.cursor = on ? "crosshair" : "";
      if (on) map.once("click", picked);
    },
    showRoute(next: MapRoute | null) {
      route.clearLayers();
      if (!next) return;
      const line = L.polyline(next.path, {
        color: "#2a78d6",
        weight: 4,
        opacity: 0.85,
        interactive: false,
      }).addTo(route);
      for (const stop of next.stops)
        L.marker([stop.lat, stop.lng], {
          interactive: false,
          icon: L.divIcon({
            className: "geoview-stop",
            html: `<span>${escapeHtml(stop.label)}</span>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          }),
        }).addTo(route);
      map.fitBounds(line.getBounds().pad(0.15), { animate: false, ...clear() });
    },
  };
}
