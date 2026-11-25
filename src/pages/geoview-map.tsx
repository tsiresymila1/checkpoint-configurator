import { useCallback, useEffect, useRef, useState } from "react";
import { MapPinned, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  findPlaces,
  geocodeMany,
  locateMany,
  type Hit,
} from "./geoview-geocode";
import { CATEGORIES, type Engine, type EngineEvents, type Insets, type Point } from "./geoview-engine";
import { createGoogleEngine } from "./geoview-google";
import {
  createLeafletEngine,
  OSM_ATTRIBUTION,
  OSM_TILES,
} from "./geoview-leaflet";
import type { CrmRecord, Place } from "./geoview-types";
import { isPlaceholderAddress, type LatLng } from "./geoview-geo";
import { GeoTools, type Located } from "./geoview-tools";
import type { PanelHeadRender, Tool } from "./geoview-panel";
import type { RoutePlan } from "./geoview-plan";

const PROVIDER_STORE = "geoview-provider";

type Provider = "osm" | "google";
/** Where a record picked in the list ended up. */
export type LocateState = "found" | "approximate" | "none" | "notfound";

const isDark = () => document.documentElement.dataset.theme === "dark";

/** The part of the map that the open panel and the toolbar hide, so the points are kept clear of it. */
function overlayInsets(canvas: HTMLElement): Insets {
  const map = canvas.getBoundingClientRect(),
    insets = { top: 0, right: 0, bottom: 0, left: 0 },
    toolbar = document.querySelector<HTMLElement>(".geoview-map-tools"),
    panel = document.querySelector<HTMLElement>(
      ".geoview-results:not([hidden]), .geoview-tools:not([hidden])",
    );
  if (toolbar) insets.top = Math.max(0, toolbar.getBoundingClientRect().bottom - map.top + 8);
  if (panel && getComputedStyle(panel).display !== "none") {
    const box = panel.getBoundingClientRect();
    if (box.width >= map.width - 2) insets.bottom = Math.max(0, map.bottom - box.top + 8);
    else insets.left = Math.max(0, box.right - map.left + 12);
  }
  // Never leave the points a sliver of map.
  if (map.width - insets.left - insets.right < 150) insets.left = insets.right = 0;
  if (map.height - insets.top - insets.bottom < 140) insets.top = insets.bottom = 0;
  return insets;
}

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
  loading = "",
  tab,
  onTab,
  toolsOpen,
  head,
  onPicking,
  focus,
  onLocate,
  replot = 0,
  onSelect,
  onSelectPlace,
}: {
  records: CrmRecord[];
  tileUrl?: string;
  attribution?: string;
  googleKey?: string;
  plan: RoutePlan;
  /** What is going on while the CRM is being read (shown on the map, which may have no panel open). */
  loading?: string;
  /** The tool of the panel over the map, whether that panel is open, and its title bar. */
  tab: Tool;
  onTab: (tab: Tool) => void;
  toolsOpen: boolean;
  head: PanelHeadRender;
  /** True while the next click on the map is meant to choose a point (the panel gets out of the way). */
  onPicking?: (picking: boolean) => void;
  /** A record picked in the list: the map goes to its address. A new object each time, so the same record can be asked again. */
  focus?: { record: CrmRecord } | null;
  /** What came of looking for a record's address: the list marks the ones that could not be placed. */
  onLocate?: (entries: [CrmRecord, LocateState][]) => void;
  /** Changes when the addresses must be looked up again (the server repaired some). */
  replot?: number;
  onSelect?: (record: CrmRecord, at: Point) => void;
  onSelectPlace?: (place: Place) => void;
}) {
  const node = useRef<HTMLDivElement>(null),
    [engine, setEngine] = useState<Engine | null>(null),
    [choice, setChoice] = useState<Provider | null>(savedProvider),
    [dark, setDark] = useState(isDark),
    [category, setCategory] = useState<string | null>(null),
    [plot, setPlot] = useState(true),
    [plotting, setPlotting] = useState(false),
    [message, setMessage] = useState(""),
    [placesNote, setPlacesNote] = useState(""),
    [error, setError] = useState(""),
    [query, setQuery] = useState(""),
    [searching, setSearching] = useState(false),
    [results, setResults] = useState<Hit[]>([]),
    [located, setLocated] = useState<Located[]>([]),
    [lastHit, setLastHit] = useState<Hit | null>(null),
    [picking, setPicking] = useState(false),
    picker = useRef<((at: LatLng) => void) | null>(null),
    callbacks = useRef({ onSelect, onSelectPlace, onPicking, onLocate }),
    darkNow = useRef(dark);
  callbacks.current = { onSelect, onSelectPlace, onPicking, onLocate };
  useEffect(() => callbacks.current.onPicking?.(picking), [picking]);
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
      insets: () => overlayInsets(host),
      error: (text) => live && setError(text),
      pick: (at) => {
        const handler = picker.current;
        picker.current = null;
        setPicking(false);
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

  // Plot the CRM addresses (every record of the list). What the server already knows comes at once; the rest
  // is located in the background by the server (or, with Google, by this browser) and appears as it comes.
  useEffect(() => {
    if (!engine || !plot) return;
    let live = true;
    const control = new AbortController();
    const source = records.filter((r) => r.address && !isPlaceholderAddress(r.address));
    const byAddress = new Map<string, CrmRecord[]>();
    for (const record of source)
      byAddress.set(record.address, [...(byAddress.get(record.address) ?? []), record]);
    const addresses = [...byAddress.keys()];
    engine.clearRecords();
    setLocated([]);
    setError("");
    if (!source.length) {
      setPlotting(false);
      setMessage(records.length ? "None of these records has an address that can be located." : "");
      return;
    }
    setPlotting(true);
    setMessage(`Locating ${source.length} CRM record${source.length === 1 ? "" : "s"}…`);
    const points: [number, number][] = [];
    let placed = 0,
      approximate = 0,
      fitted = false,
      buffer: Located[] = [],
      marks: [CrmRecord, LocateState][] = [],
      note = "";
    const fitOnce = () => {
      if (fitted || !points.length) return;
      fitted = true;
      engine.fit(points);
    };
    // Many hits arrive together: the React state and the list's tags are updated a few times a second.
    const flush = () => {
      if (!live) return;
      if (buffer.length) {
        const chunk = buffer;
        buffer = [];
        setLocated((now) => now.concat(chunk));
      }
      if (marks.length) {
        const chunk = marks;
        marks = [];
        callbacks.current.onLocate?.(chunk);
      }
      setMessage(
        `${placed} of ${source.length} CRM records placed${approximate ? `, ${approximate} approximate` : ""}${note ? `. ${note}` : ""}`,
      );
    };
    const timer = window.setInterval(flush, 400);
    const deliver = (address: string, hit: Hit) => {
      if (!live) return;
      const at: Point = { lat: hit.lat, lng: hit.lng, precision: hit.precision };
      for (const record of byAddress.get(address) ?? []) {
        engine.addRecord(record, at);
        points.push([hit.lat, hit.lng]);
        placed += 1;
        if (hit.precision === "area") approximate += 1;
        buffer.push({ record, ...at });
        marks.push([record, hit.precision === "area" ? "approximate" : "found"]);
      }
    };
    const missing = (list: string[]) => {
      for (const address of list)
        for (const record of byAddress.get(address) ?? []) marks.push([record, "notfound"]);
    };
    // A short wait first: typing in a filter changes the list many times in a second.
    const start = window.setTimeout(() => {
      void (async () => {
        let problem = "";
        if (engine.geocode) {
          const result = await geocodeMany(addresses, {
            external: engine.geocode,
            signal: control.signal,
            onHit: deliver,
            onProgress(done, total) {
              if (live && done < total) note = `Locating addresses: ${done} of ${total}…`;
              fitOnce();
            },
          });
          missing(result.notFound);
          problem = result.error;
        } else {
          problem = await locateMany(addresses, {
            signal: control.signal,
            onHit: deliver,
            onMissing: missing,
            onKnown: () => {
              flush();
              fitOnce();
            },
            onProgress(left, minutes) {
              const time = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
              note = left
                ? `${left} address${left === 1 ? "" : "es"} still being located by the server (about ${time}): they appear as they are found`
                : "";
            },
          });
        }
        if (!live) return;
        note = "";
        fitOnce();
        flush();
        if (problem) setError(problem);
        setPlotting(false);
      })();
    }, 350);
    return () => {
      live = false;
      control.abort();
      window.clearTimeout(start);
      window.clearInterval(timer);
      engine.clearRecords();
      setPlotting(false);
    };
  }, [engine, plot, records, replot]);

  // A record picked in the list: find its address (from the shared memory, or by asking once) and go there.
  useEffect(() => {
    if (!focus || !engine) return;
    const { record } = focus;
    if (record.address && isPlaceholderAddress(record.address)) {
      callbacks.current.onLocate?.([[record, "none"]]);
      return setMessage(`${record.name} has no usable address in Zoho (${record.address}).`);
    }
    if (!record.address) {
      callbacks.current.onLocate?.([[record, "none"]]);
      return setMessage(
        record.module === "Deals"
          ? `${record.name} has no address, and neither has its account in Zoho.`
          : `${record.name} has no address in Zoho.`,
      );
    }
    let live = true,
      found = false;
    setMessage(`Locating ${record.name}…`);
    void geocodeMany([record.address], {
      external: engine.geocode,
      onHit(_, hit) {
        if (!live) return;
        found = true;
        callbacks.current.onLocate?.([[record, hit.precision === "area" ? "approximate" : "found"]]);
        const shown = { ...hit, label: `${record.name} — ${record.address}` };
        // A click on the point opens the panel of the record, as a click on any other point does.
        engine.showPlace(shown, () =>
          callbacks.current.onSelect?.(record, { lat: hit.lat, lng: hit.lng, precision: hit.precision }),
        );
        setLastHit(shown);
        setMessage(`${record.name}${hit.precision === "area" ? " (approximate: street not found)" : ""}`);
      },
    }).then((result) => {
      if (live && !found) {
        // A failed service (error) is not an unknown address: only the second is marked on the record.
        if (!result.error) callbacks.current.onLocate?.([[record, "notfound"]]);
        setMessage(result.error || `The address of ${record.name} could not be found.`);
      }
    });
    return () => {
      live = false;
    };
  }, [focus, engine]);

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

  // Stable: the tools cancel a pending pick when this function changes.
  const requestPick = useCallback(
    (handler: ((at: LatLng) => void) | null) => {
      picker.current = handler;
      setPicking(!!handler);
      engine?.setPicking(!!handler);
    },
    [engine],
  );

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
          disabled={!engine}
          onClick={() => setPlot((value) => !value)}
          title={plot ? "Hide the CRM addresses" : "Show the CRM addresses on the map"}
        >
          <MapPinned size={16} />
          <span className="geoview-plot-label">
            {plot ? "Hide CRM addresses" : "Show CRM addresses"}
          </span>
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
        {(loading || message) && (
          <span className="geoview-map-status" role="status" title={loading || message}>
            {loading || message}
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
      {picking && (
        <p className="geoview-pick-banner" role="status">
          Tap the map to choose the point
        </p>
      )}
      {error && (
        <p className="geoview-map-error" role="alert">
          {error}
        </p>
      )}
      <p className="geoview-map-footnote">
        Every CRM address is located once, with OpenStreetMap&apos;s public
        address service (about one per second, in the background), then kept
        for everybody.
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
      tab={tab}
      onTab={onTab}
      open={toolsOpen}
      head={head}
      ensurePlotted={() => setPlot(true)}
      requestPick={requestPick}
      onSelect={(record, at) => callbacks.current.onSelect?.(record, at)}
    />
    </>
  );
}
