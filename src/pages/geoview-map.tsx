import { useEffect, useRef, useState } from "react";
import { MapPinned, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  findPlaces,
  geocodeAddress,
  unknownAddresses,
  type Hit,
} from "./geoview-geocode";
import { CATEGORIES, type Engine, type EngineEvents } from "./geoview-engine";
import { createGoogleEngine } from "./geoview-google";
import {
  createLeafletEngine,
  OSM_ATTRIBUTION,
  OSM_TILES,
} from "./geoview-leaflet";
import type { CrmRecord, Place } from "./geoview-types";
import type { LatLng } from "./geoview-geo";
import { GeoTools, type Located } from "./geoview-tools";
import type { RoutePlan } from "./geoview-plan";

const MAX_PLOTTED = 25;
const PROVIDER_STORE = "geoview-provider";

type Provider = "osm" | "google";

const isDark = () => document.documentElement.dataset.theme === "dark";

function savedProvider(): Provider | null {
  try {
    const value = localStorage.getItem(PROVIDER_STORE);
    return value === "osm" || value === "google" ? value : null;
  } catch {
    return null;
  }
}

/** The CRM addresses, searched places and nearby places on a map: OpenStreetMap (Leaflet, no key, no
 * billing) or, when a Google Maps key is set, Google Maps. */
export function GeoMap({
  records,
  tileUrl = OSM_TILES,
  attribution = OSM_ATTRIBUTION,
  googleKey = "",
  plan,
  onSelect,
  onSelectPlace,
}: {
  records: CrmRecord[];
  tileUrl?: string;
  attribution?: string;
  googleKey?: string;
  plan: RoutePlan;
  onSelect?: (record: CrmRecord, at: { lat: number; lng: number }) => void;
  onSelectPlace?: (place: Place) => void;
}) {
  const node = useRef<HTMLDivElement>(null),
    [engine, setEngine] = useState<Engine | null>(null),
    [choice, setChoice] = useState<Provider | null>(savedProvider),
    [dark, setDark] = useState(isDark),
    [category, setCategory] = useState<string | null>(null),
    [plot, setPlot] = useState(false),
    [plotting, setPlotting] = useState(false),
    [message, setMessage] = useState(""),
    [placesNote, setPlacesNote] = useState(""),
    [error, setError] = useState(""),
    [query, setQuery] = useState(""),
    [searching, setSearching] = useState(false),
    [results, setResults] = useState<Hit[]>([]),
    [located, setLocated] = useState<Located[]>([]),
    [lastHit, setLastHit] = useState<Hit | null>(null),
    picker = useRef<((at: LatLng) => void) | null>(null),
    callbacks = useRef({ onSelect, onSelectPlace }),
    darkNow = useRef(dark);
  callbacks.current = { onSelect, onSelectPlace };
  darkNow.current = dark;
  // Google is the default as soon as a key is set; the choice is remembered in this browser.
  const provider: Provider = googleKey && choice !== "osm" ? "google" : "osm";

  useEffect(() => {
    const watch = new MutationObserver(() => setDark(isDark()));
    watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!node.current) return;
    const host = node.current;
    let live = true,
      made: Engine | null = null;
    setError("");
    setPlacesNote("");
    const events: EngineEvents = {
      selectRecord: (record, at) => callbacks.current.onSelect?.(record, at),
      selectPlace: (place) => callbacks.current.onSelectPlace?.(place),
      placesNote: (text) => live && setPlacesNote(text),
      error: (text) => live && setError(text),
      pick: (at) => {
        const handler = picker.current;
        picker.current = null;
        handler?.(at);
      },
    };
    void (async () => {
      try {
        const next =
          provider === "google"
            ? await createGoogleEngine(host, googleKey, darkNow.current, events)
            : createLeafletEngine(host, { tileUrl, attribution }, events);
        if (!live) return next.destroy();
        made = next;
        setEngine(next);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
      made?.destroy();
      setEngine(null);
    };
  }, [provider, googleKey, tileUrl, attribution]);

  useEffect(() => engine?.setDark(dark), [engine, dark]);
  useEffect(
    () => engine?.setCategory(provider === "osm" ? category : null),
    [engine, category, provider],
  );

  // Plot the visible CRM addresses: each is asked to the address service once, a second apart.
  useEffect(() => {
    if (!engine || !plot) return;
    let live = true;
    const addresses = records.filter((r) => r.address).slice(0, MAX_PLOTTED);
    engine.clearRecords();
    setLocated([]);
    setPlotting(true);
    setError("");
    const waiting = unknownAddresses(addresses.map((r) => r.address));
    setMessage(
      waiting
        ? `Looking up ${waiting} address${waiting === 1 ? "" : "es"}, about one per second...`
        : "",
    );
    void (async () => {
      const points: [number, number][] = [];
      let done = 0;
      for (const record of addresses) {
        if (!live) return;
        try {
          const hit = await geocodeAddress(record.address);
          if (hit && live) {
            points.push([hit.lat, hit.lng]);
            engine.addRecord(record, { lat: hit.lat, lng: hit.lng });
            setLocated((now) => [...now, { record, lat: hit.lat, lng: hit.lng }]);
          }
        } catch (e) {
          if (live) setError((e as Error).message);
          break;
        }
        done += 1;
        if (live && waiting)
          setMessage(`Plotting ${done} of ${addresses.length}...`);
      }
      if (!live) return;
      if (points.length) engine.fit(points);
      setMessage(
        points.length
          ? `${points.length} of ${addresses.length} visible CRM addresses plotted`
          : "No visible CRM records have a mappable address.",
      );
      setPlotting(false);
    })();
    return () => {
      live = false;
      engine.clearRecords();
      setPlotting(false);
    };
  }, [engine, plot, records]);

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
    engine?.showPlace(hit);
    setLastHit(hit);
    setMessage(`Place selected: ${hit.label.split(",")[0]}`);
    setResults([]);
  }

  function pickProvider(next: Provider) {
    setChoice(next);
    try {
      localStorage.setItem(PROVIDER_STORE, next);
    } catch {
      // Private mode: the choice only lasts for this visit.
    }
  }

  function requestPick(handler: ((at: LatLng) => void) | null) {
    picker.current = handler;
    engine?.setPicking(!!handler);
  }

  return (
    <>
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
          disabled={!engine || plotting || !records.some((r) => r.address)}
          onClick={() => setPlot((value) => !value)}
        >
          <MapPinned size={16} />
          {plotting
            ? "Plotting addresses…"
            : plot
              ? "Hide CRM addresses"
              : "Plot visible CRM addresses"}
        </Button>
        {googleKey && (
          <div className="geoview-provider" role="group" aria-label="Map">
            {(["google", "osm"] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={provider === item}
                onClick={() => pickProvider(item)}
              >
                {item === "google" ? "Google" : "OpenStreetMap"}
              </button>
            ))}
          </div>
        )}
        {message && (
          <span className="geoview-map-status" role="status">
            {message}
          </span>
        )}
        {provider === "osm" && (
          <div className="geoview-chips" role="group" aria-label="Places">
            {CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={category === item.id}
                onClick={() =>
                  setCategory((now) => (now === item.id ? null : item.id))
                }
              >
                {item.label}
              </button>
            ))}
            {placesNote && (
              <span className="geoview-map-status" role="status">
                {placesNote}
              </span>
            )}
          </div>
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
        {provider === "google"
          ? " Click a restaurant, shop or other place on the map for its Google card."
          : " Pick a place type above to see places around the visible area."}
      </p>
    </section>
    <GeoTools
      engine={engine}
      located={located}
      lastHit={lastHit}
      plan={plan}
      ensurePlotted={() => setPlot(true)}
      requestPick={requestPick}
      onSelect={(record, at) => callbacks.current.onSelect?.(record, at)}
    />
    </>
  );
}
