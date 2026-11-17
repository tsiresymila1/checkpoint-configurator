import { useCallback, useEffect, useRef, useState } from "react";
import { MapPinned, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  findPlaces,
  geocodeMany,
  unknownAddresses,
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
import type { LatLng } from "./geoview-geo";
import { GeoTools, type Located } from "./geoview-tools";
import type { PanelHeadRender, Tool } from "./geoview-panel";
import type { RoutePlan } from "./geoview-plan";

const MAX_PLOTTED = 100;
const MAX_SCANNED = 400;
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
  recordsKey,
  loadAll,
  tab,
  onTab,
  toolsOpen,
  head,
  onPicking,
  focus,
  onLocate,
  onSelect,
  onSelectPlace,
}: {
  records: CrmRecord[];
  tileUrl?: string;
  attribution?: string;
  googleKey?: string;
  plan: RoutePlan;
  /** Changes when the list changes (module, page, filters): a scan of the old list is dropped. */
  recordsKey: string;
  /** Loads every record of the list (all its pages), or is missing when the list cannot be scanned. */
  loadAll?: (
    progress: (count: number) => void,
    signal: AbortSignal,
  ) => Promise<CrmRecord[]>;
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
  onLocate?: (record: CrmRecord, state: LocateState) => void;
  onSelect?: (record: CrmRecord, at: Point) => void;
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
    [scanned, setScanned] = useState<CrmRecord[] | null>(null),
    [scanning, setScanning] = useState<number | null>(null),
    scanControl = useRef<AbortController | null>(null),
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

  // Plot the CRM addresses (the visible page, or every record after a scan). Known addresses come from the
  // server's memory at once; the others are looked up once, by the server or, with Google, by this browser.
  useEffect(() => {
    if (!engine || !plot) return;
    let live = true;
    const control = new AbortController();
    const source = (scanned ?? records)
      .filter((r) => r.address)
      .slice(0, scanned ? MAX_SCANNED : MAX_PLOTTED);
    const byAddress = new Map<string, CrmRecord[]>();
    for (const record of source)
      byAddress.set(record.address, [...(byAddress.get(record.address) ?? []), record]);
    engine.clearRecords();
    setLocated([]);
    setPlotting(true);
    setError("");
    const waiting = unknownAddresses(source.map((r) => r.address));
    setMessage(waiting ? `Locating ${waiting} address${waiting === 1 ? "" : "es"}…` : "");
    const points: [number, number][] = [];
    let placed = 0,
      approximate = 0;
    void (async () => {
      const result = await geocodeMany([...byAddress.keys()], {
        external: engine.geocode,
        signal: control.signal,
        onHit(address, hit) {
          if (!live) return;
          const at: Point = { lat: hit.lat, lng: hit.lng, precision: hit.precision };
          for (const record of byAddress.get(address) ?? []) {
            engine.addRecord(record, at);
            points.push([hit.lat, hit.lng]);
            placed += 1;
            if (hit.precision === "area") approximate += 1;
            setLocated((now) => [...now, { record, ...at }]);
          }
        },
        onProgress(done, total) {
          if (live && done < total) setMessage(`Locating addresses: ${done} of ${total}…`);
        },
      });
      if (!live) return;
      if (points.length) engine.fit(points);
      if (result.error) setError(result.error);
      const notes = [
        approximate && `${approximate} approximate (street not found)`,
        result.notFound.length && `${result.notFound.length} address${result.notFound.length === 1 ? "" : "es"} not found`,
        result.undone.length && `${result.undone.length} not done yet`,
      ].filter(Boolean);
      setMessage(
        placed
          ? `${placed} of ${source.length} CRM records placed${notes.length ? `: ${notes.join(", ")}` : ""}`
          : "No CRM record has an address that could be placed.",
      );
      setPlotting(false);
    })();
    return () => {
      live = false;
      control.abort();
      engine.clearRecords();
      setPlotting(false);
    };
  }, [engine, plot, records, scanned]);

  // A record picked in the list: find its address (from the shared memory, or by asking once) and go there.
  useEffect(() => {
    if (!focus || !engine) return;
    const { record } = focus;
    if (!record.address) {
      callbacks.current.onLocate?.(record, "none");
      return setMessage(
        record.module === "Deals"
          ? `${record.name} has no address: a deal uses the address of its account (open Accounts first).`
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
        callbacks.current.onLocate?.(record, hit.precision === "area" ? "approximate" : "found");
        const shown = { ...hit, label: `${record.name} — ${record.address}` };
        engine.showPlace(shown);
        setLastHit(shown);
        setMessage(`${record.name}${hit.precision === "area" ? " (approximate: street not found)" : ""}`);
      },
    }).then((result) => {
      if (live && !found) {
        // A failed service (error) is not an unknown address: only the second is marked on the record.
        if (!result.error) callbacks.current.onLocate?.(record, "notfound");
        setMessage(result.error || `The address of ${record.name} could not be found.`);
      }
    });
    return () => {
      live = false;
    };
  }, [focus, engine]);

  // A new list (another module, page or filter) drops the scan of the previous one.
  useEffect(() => {
    scanControl.current?.abort();
    setScanned(null);
    setScanning(null);
  }, [recordsKey]);
  useEffect(() => () => scanControl.current?.abort(), []);

  async function scan() {
    if (!loadAll) return;
    scanControl.current?.abort();
    const control = new AbortController();
    scanControl.current = control;
    setScanning(0);
    setError("");
    try {
      const all = await loadAll((count) => setScanning(count), control.signal);
      if (control.signal.aborted) return;
      setScanned(all);
      setPlot(true);
    } catch (e) {
      if (!control.signal.aborted) setError((e as Error).message);
    } finally {
      if (scanControl.current === control) setScanning(null);
    }
  }

  function cancelScan() {
    scanControl.current?.abort();
    setScanning(null);
  }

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
          disabled={!engine || plotting || !records.some((r) => r.address)}
          onClick={() => setPlot((value) => !value)}
          title={plot ? "Hide the CRM addresses" : "Plot the visible CRM addresses"}
        >
          <MapPinned size={16} />
          <span className="geoview-plot-label">
            {plotting
              ? "Plotting addresses…"
              : plot
                ? "Hide CRM addresses"
                : "Plot visible CRM addresses"}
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
        {message && (
          <span className="geoview-map-status" role="status" title={message}>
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
      scan={
        loadAll
          ? { count: scanned?.length ?? null, loading: scanning, start: () => void scan(), cancel: cancelScan }
          : null
      }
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
