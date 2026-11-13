import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPinned, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  findPlaces,
  geocodeAddress,
  unknownAddresses,
  type Hit,
} from "./geoview-geocode";
import type { CrmRecord } from "./geoview-types";

export type MapRecord = CrmRecord;

// The server fetches the tiles from OpenStreetMap, identifies itself and keeps them for a week.
export const OSM_TILES = "/api/geo/tiles/{z}/{x}/{y}.png";
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const MAX_PLOTTED = 25;

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
}

const recordStyle: L.CircleMarkerOptions = {
  radius: 8,
  color: "#ffffff",
  weight: 2,
  fillColor: "#168078",
  fillOpacity: 0.95,
};
const placeStyle: L.CircleMarkerOptions = {
  radius: 9,
  color: "#ffffff",
  weight: 2,
  fillColor: "#2a78d6",
  fillOpacity: 0.95,
};

/** The CRM addresses and searched places on an OpenStreetMap map (Leaflet). No key, no billing. */
export function GeoMap({
  records,
  tileUrl = OSM_TILES,
  attribution = OSM_ATTRIBUTION,
  onSelect,
}: {
  records: MapRecord[];
  tileUrl?: string;
  attribution?: string;
  onSelect?: (record: CrmRecord, place: { lat: number; lng: number }) => void;
}) {
  const node = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    recordLayer = useRef<L.LayerGroup | null>(null),
    placeLayer = useRef<L.LayerGroup | null>(null),
    [ready, setReady] = useState(false),
    [plot, setPlot] = useState(false),
    [plotting, setPlotting] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [query, setQuery] = useState(""),
    [searching, setSearching] = useState(false),
    [results, setResults] = useState<Hit[]>([]),
    pick = useRef(onSelect);
  pick.current = onSelect;

  useEffect(() => {
    if (!node.current) return;
    const instance = L.map(node.current, {
      center: [30, -30],
      zoom: 2,
      worldCopyJump: true,
      zoomControl: false,
    });
    L.control.zoom({ position: "bottomright" }).addTo(instance);
    const tiles = L.tileLayer(tileUrl, { maxZoom: 19, attribution }).addTo(
      instance,
    );
    let failed = 0;
    tiles.on("tileerror", () => {
      failed += 1;
      if (failed === 4)
        setError(
          "Map tiles could not be loaded. The map server may be refusing requests: try again later or set another tile provider (GEOVIEW_TILE_URL).",
        );
    });
    tiles.on("load", () => {
      if (failed < 4) failed = 0;
    });
    recordLayer.current = L.layerGroup().addTo(instance);
    placeLayer.current = L.layerGroup().addTo(instance);
    map.current = instance;
    const resize = new ResizeObserver(() => instance.invalidateSize());
    resize.observe(node.current);
    setReady(true);
    return () => {
      resize.disconnect();
      instance.remove();
      map.current = null;
      setReady(false);
    };
  }, [tileUrl, attribution]);

  // Plot the visible CRM addresses: each is asked to the address service once, a second apart.
  useEffect(() => {
    if (!ready || !plot || !map.current || !recordLayer.current) return;
    let live = true;
    const layer = recordLayer.current,
      located = records.filter((r) => r.address).slice(0, MAX_PLOTTED);
    layer.clearLayers();
    setPlotting(true);
    setError("");
    const waiting = unknownAddresses(located.map((r) => r.address));
    setMessage(
      waiting
        ? `Looking up ${waiting} address${waiting === 1 ? "" : "es"}, about one per second...`
        : "",
    );
    void (async () => {
      const points: L.LatLngTuple[] = [];
      let done = 0;
      for (const record of located) {
        if (!live) return;
        try {
          const hit = await geocodeAddress(record.address);
          if (hit && live) {
            const point: L.LatLngTuple = [hit.lat, hit.lng];
            points.push(point);
            const marker = L.circleMarker(point, recordStyle)
              .bindTooltip(
                `<strong>${escapeHtml(record.name)}</strong><br>${escapeHtml(record.address)}`,
                { direction: "top", offset: [0, -6], className: "geoview-tooltip" },
              )
              .on("click", () => {
                marker.closeTooltip();
                pick.current?.(record, { lat: hit.lat, lng: hit.lng });
              })
              .on("mouseover", () => marker.setStyle({ radius: 10, fillColor: "#0e5d57" }))
              .on("mouseout", () => marker.setStyle(recordStyle))
              .addTo(layer);
          }
        } catch (e) {
          if (live) setError((e as Error).message);
          break;
        }
        done += 1;
        if (live && waiting)
          setMessage(`Plotting ${done} of ${located.length}...`);
      }
      if (!live) return;
      if (points.length)
        map.current?.fitBounds(L.latLngBounds(points).pad(0.2), {
          maxZoom: 13,
        });
      setMessage(
        points.length
          ? `${points.length} of ${located.length} visible CRM addresses plotted`
          : "No visible CRM records have a mappable address.",
      );
      setPlotting(false);
    })();
    return () => {
      live = false;
      layer.clearLayers();
      setPlotting(false);
    };
  }, [ready, plot, records]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!query.trim() || searching) return;
    setSearching(true);
    setError("");
    try {
      const found = await findPlaces(query.trim());
      setResults(found);
      if (!found.length)
        setError("No place found. Try a city or a full address.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  }

  function show(hit: Hit) {
    placeLayer.current?.clearLayers();
    L.circleMarker([hit.lat, hit.lng], placeStyle)
      .bindPopup(escapeHtml(hit.label))
      .addTo(placeLayer.current!)
      .openPopup();
    map.current?.flyTo([hit.lat, hit.lng], Math.max(map.current.getZoom(), 12));
    setMessage(`Place selected: ${hit.label.split(",")[0]}`);
    setResults([]);
  }

  return (
    <section className="geoview-map-panel" aria-label="CRM map">
      <div className="geoview-map-canvas" ref={node} />
      <div className="geoview-map-tools">
        <form className="geoview-place-slot" onSubmit={submit} role="search">
          <Search size={15} aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search a place, then press Enter"
            aria-label="Search a place"
            maxLength={200}
          />
          {results.length > 0 && (
            <ul
              className="geoview-place-results"
              role="listbox"
              aria-label="Places found"
            >
              {results.map((hit) => (
                <li key={`${hit.lat},${hit.lng}`}>
                  <button type="button" onClick={() => show(hit)}>
                    {hit.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>
        <Button
          variant="outline"
          disabled={!ready || plotting || !records.some((r) => r.address)}
          onClick={() => setPlot((value) => !value)}
        >
          <MapPinned size={16} />
          {plotting
            ? "Plotting addresses…"
            : plot
              ? "Hide CRM addresses"
              : "Plot visible CRM addresses"}
        </Button>
        {message && (
          <span className="geoview-map-status" role="status">
            {message}
          </span>
        )}
      </div>
      {error && (
        <p className="geoview-map-error" role="alert">
          {error}
        </p>
      )}
      <p className="geoview-map-footnote">
        Plotting asks up to {MAX_PLOTTED} visible CRM addresses to
        OpenStreetMap&apos;s public address service, about one per second; the
        answers are kept in this browser.
      </p>
    </section>
  );
}
