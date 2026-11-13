import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Building2, MapPinned, RefreshCw, Search } from "lucide-react";
import "./geoview.css";

type Module = "Accounts" | "Deals" | "Vendors";
type CrmRecord = {
  id: string;
  module: Module;
  name: string;
  address: string;
  city: string;
  state: string;
  country: string;
  industry: string;
  storage_type: string;
  account_id: string;
  account_name: string;
  deal_number: string;
  stage: string;
  owner: string;
};
type GeoConfig = {
  google_maps_api_key: string;
  modules: Record<Module, boolean>;
  zoho_error: string;
};
type Page = { items: CrmRecord[]; page: number; has_more: boolean };
type PlaceRow = { id: string; name: string; address: string; location: any };

declare global {
  interface Window {
    google?: any;
  }
}

let mapsLoading: Promise<any> | null = null;
function loadGoogleMaps(key: string) {
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google);
  if (mapsLoading) return mapsLoading;
  mapsLoading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&libraries=places`;
    script.async = true;
    script.onload = () => resolve(window.google);
    script.onerror = () => {
      mapsLoading = null;
      reject(new Error("Google Maps could not load. Check the API key and enabled APIs."));
    };
    document.head.append(script);
  });
  return mapsLoading;
}

function GeoMap({
  apiKey,
  records,
}: {
  apiKey: string;
  records: CrmRecord[];
}) {
  const mapNode = useRef<HTMLDivElement>(null),
    searchNode = useRef<HTMLDivElement>(null),
    mapRef = useRef<any>(null),
    markers = useRef<any[]>([]),
    placeMarkers = useRef<any[]>([]),
    geocoder = useRef<any>(null),
    geocoded = useRef(new Map<string, any>()),
    [mapReady, setMapReady] = useState(false),
    [mapError, setMapError] = useState(""),
    [plotting, setPlotting] = useState(false),
    [plotMessage, setPlotMessage] = useState(""),
    [selectedPlace, setSelectedPlace] = useState<PlaceRow | null>(null),
    [plot, setPlot] = useState(false);

  useEffect(() => {
    let live = true;
    void loadGoogleMaps(apiKey)
      .then(async (google) => {
        const [{ Map }, { PlaceAutocompleteElement }] = await Promise.all([
          google.maps.importLibrary("maps"),
          google.maps.importLibrary("places"),
        ]);
        if (!live || !mapNode.current || !searchNode.current) return;
        const map = new Map(mapNode.current, {
          center: { lat: 0, lng: 20 },
          zoom: 2,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          clickableIcons: false,
        });
        mapRef.current = map;
        geocoder.current = new google.maps.Geocoder();
        const autocomplete = new PlaceAutocompleteElement();
        autocomplete.setAttribute("placeholder", "Search a place");
        autocomplete.className = "geoview-place-search";
        autocomplete.addEventListener("gmp-select", async (event: any) => {
          try {
            const place = event.placePrediction.toPlace();
            await place.fetchFields({ fields: ["id", "displayName", "formattedAddress", "location"] });
            if (!place.location) return;
            placeMarkers.current.forEach((marker) => marker.setMap(null));
            const marker = new google.maps.Marker({
              map,
              position: place.location,
              title: place.displayName || "Google place",
              icon: { url: "https://maps.google.com/mapfiles/ms/icons/blue-dot.png" },
            });
            placeMarkers.current = [marker];
            map.panTo(place.location);
            map.setZoom(Math.max(map.getZoom() || 10, 12));
            setSelectedPlace({
              id: String(place.id || ""),
              name: String(place.displayName || "Google place"),
              address: String(place.formattedAddress || ""),
              location: place.location,
            });
          } catch {
            setMapError("That place could not be loaded. Try another search.");
          }
        });
        searchNode.current.append(autocomplete);
        setMapReady(true);
      })
      .catch((error: Error) => live && setMapError(error.message));
    return () => {
      live = false;
      markers.current.forEach((marker) => marker.setMap(null));
      placeMarkers.current.forEach((marker) => marker.setMap(null));
      if (searchNode.current) searchNode.current.replaceChildren();
    };
  }, [apiKey]);

  useEffect(() => {
    if (!mapReady || !plot || !mapRef.current) return;
    let live = true;
    const map = mapRef.current,
      google = window.google;
    markers.current.forEach((marker) => marker.setMap(null));
    markers.current = [];
    setPlotting(true);
    setMapError("");
    const points: Array<{ record: CrmRecord; location: any }> = [];
    const located = records.filter((record) => record.address).slice(0, 25);
    async function run() {
      for (const record of located) {
        if (!live) return;
        const cached = geocoded.current.get(`${record.id}:${record.address}`);
        if (cached) {
          points.push({ record, location: cached });
          continue;
        }
        try {
          const result = await geocoder.current.geocode({ address: record.address });
          const location = result.results?.[0]?.geometry?.location;
          if (location) {
            geocoded.current.set(`${record.id}:${record.address}`, location);
            points.push({ record, location });
          }
        } catch {
          // One bad address should not prevent other CRM records from appearing.
        }
      }
      if (!live) return;
      const bounds = new google.maps.LatLngBounds();
      markers.current = points.map(({ record, location }) => {
        const marker = new google.maps.Marker({
          map,
          position: location,
          title: record.name,
        });
        const info = new google.maps.InfoWindow({
          content: `<strong>${escapeHtml(record.name)}</strong><br>${escapeHtml(record.address)}`,
        });
        marker.addListener("click", () => info.open({ map, anchor: marker }));
        bounds.extend(location);
        return marker;
      });
      if (points.length) map.fitBounds(bounds);
      setPlotMessage(
        points.length
          ? `${points.length} of ${located.length} visible CRM addresses plotted`
          : "No visible CRM records have a mappable address.",
      );
      setPlotting(false);
    }
    void run();
    return () => {
      live = false;
      markers.current.forEach((marker) => marker.setMap(null));
      markers.current = [];
    };
  }, [mapReady, plot, records]);

  return (
    <section className="geoview-map-panel" aria-label="CRM map">
      <div className="geoview-map-tools">
        <div ref={searchNode} className="geoview-place-slot" />
        <Button
          variant="outline"
          disabled={!mapReady || plotting || !records.some((record) => record.address)}
          onClick={() => setPlot((value) => !value)}
        >
          <MapPinned size={16} />
          {plotting ? "Plotting addresses…" : "Plot visible CRM addresses"}
        </Button>
        {(plotMessage || selectedPlace) && (
          <span className="geoview-map-status" role="status">
            {selectedPlace
              ? `Place selected: ${selectedPlace.name}`
              : plotMessage}
          </span>
        )}
      </div>
      <div className="geoview-map-canvas" ref={mapNode} />
      {mapError && <p className="geoview-map-error" role="alert">{mapError}</p>}
      <p className="geoview-map-footnote">
        Address plotting sends up to 25 visible CRM addresses to Google Maps for geocoding. Google Maps usage may incur charges.
      </p>
    </section>
  );
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

const modules: Module[] = ["Accounts", "Deals", "Vendors"];
const labels: Record<Module, string> = {
  Accounts: "Accounts",
  Deals: "Deals",
  Vendors: "Vendors / Partners",
};

function recordsUrl(
  module: Module,
  page: number,
  filters: { search: string; location: string; industry: string; storage_type: string },
  fresh = false,
) {
  const params = new URLSearchParams({ module, page: String(page) });
  for (const [key, value] of Object.entries(filters)) {
    if (value.trim()) params.set(key, value.trim());
  }
  if (fresh) params.set("fresh", "true");
  return `/projects/sources/zoho/geoview/records?${params.toString()}`;
}

export default function GeoViewPage() {
  const [config, setConfig] = useState<GeoConfig | null>(null),
    [module, setModule] = useState<Module>("Accounts"),
    [page, setPage] = useState(1),
    [data, setData] = useState<Page | null>(null),
    [accountsForLookup, setAccountsForLookup] = useState<CrmRecord[]>([]),
    [dealsForAccounts, setDealsForAccounts] = useState<CrmRecord[]>([]),
    [busy, setBusy] = useState(true),
    [refreshing, setRefreshing] = useState(false),
    [error, setError] = useState(""),
    [query, setQuery] = useState(""),
    [locationFilter, setLocationFilter] = useState(""),
    [industry, setIndustry] = useState(""),
    [storageType, setStorageType] = useState("");
  const filters = { search: query, location: locationFilter, industry, storage_type: storageType };

  useEffect(() => {
    let live = true;
    void api<GeoConfig>("/projects/sources/zoho/geoview?fresh=true")
      .then((value) => live && setConfig(value))
      .catch((e) => live && setError((e as Error).message))
      .finally(() => live && setBusy(false));
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!config?.modules[module]) {
      setData(null);
      setRefreshing(false);
      return;
    }
    let live = true;
    setRefreshing(true);
    setError("");
    setData(null);
    const timer = window.setTimeout(() => {
      void api<Page>(recordsUrl(module, page, filters))
        .then((value) => live && setData(value))
        .catch((e) => live && setError((e as Error).message))
        .finally(() => live && setRefreshing(false));
    }, 250);
    return () => { live = false; window.clearTimeout(timer); };
  }, [config?.modules[module], module, page, query, locationFilter, industry, storageType]);

  useEffect(() => {
    if (module !== "Accounts" || !config?.modules.Deals) {
      setDealsForAccounts([]);
      return;
    }
    let live = true;
    void api<Page>("/projects/sources/zoho/geoview/records?module=Deals&page=1")
      .then((value) => live && setDealsForAccounts(value.items))
      .catch(() => live && setDealsForAccounts([]));
    return () => { live = false; };
  }, [config?.modules.Deals, module]);

  const displayRecords = useMemo(() => {
    const byId = new Map(accountsForLookup.map((account) => [account.id, account]));
    const byName = new Map(accountsForLookup.map((account) => [account.name.trim().toLocaleLowerCase(), account]));
    if (module === "Deals") {
      return (data?.items ?? []).map((deal) => {
        const account = byId.get(deal.account_id) || byName.get(deal.account_name.trim().toLocaleLowerCase());
        return account ? {
          ...deal,
          address: deal.address || account.address,
          city: deal.city || account.city,
          state: deal.state || account.state,
          country: deal.country || account.country,
          industry: deal.industry || account.industry,
          storage_type: deal.storage_type || account.storage_type,
        } : deal;
      });
    }
    if (module === "Accounts") {
      return (data?.items ?? []).map((account) => {
        const related = dealsForAccounts.filter((deal) =>
          (deal.account_id && deal.account_id === account.id) ||
          (deal.account_name && deal.account_name.trim().toLocaleLowerCase() === account.name.trim().toLocaleLowerCase()),
        );
        return { ...account, deal_number: [...new Set(related.map((deal) => deal.deal_number).filter(Boolean))].join(", ") };
      });
    }
    return data?.items ?? [];
  }, [accountsForLookup, data, dealsForAccounts, module]);

  const filtered = displayRecords;

  async function refresh() {
    setRefreshing(true);
    setError("");
    setData(null);
    try {
      const latestConfig = await api<GeoConfig>("/projects/sources/zoho/geoview?fresh=true");
      setConfig(latestConfig);
      if (!latestConfig.modules[module]) {
        setData(null);
        setError(latestConfig.zoho_error || `The ${labels[module]} read-only tool is not available in Zoho MCP.`);
        return;
      }
      const result = await api<Page>(recordsUrl(module, page, filters, true));
      setData(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <main className="geoview-page">
      <header className="geoview-heading">
        <div>
          <p className="geoview-kicker">CPG Studio · CRM intelligence</p>
          <h1>CPG GeoView</h1>
          <p>Explore Zoho CRM accounts, deals and partners on a Google map.</p>
        </div>
        <span className="geoview-connected"><span /> Zoho account data</span>
      </header>

      {!busy && config && !config.google_maps_api_key && (
        <div className="geoview-notice" role="status">
          <strong>Google Maps is not configured.</strong>
          <span>Add a restricted <code>GOOGLE_MAPS_API_KEY</code> to the server environment and enable Maps JavaScript API, Places API, and Geocoding API.</span>
        </div>
      )}
      {config?.zoho_error && <div className="geoview-notice" role="alert"><strong>Zoho connection unavailable.</strong><span>{config.zoho_error}</span></div>}
      {error && <p className="geoview-error" role="alert">{error}</p>}

      <div className="geoview-workspace">
        <section className="geoview-results" aria-label="CRM records">
          <div className="geoview-module-tabs" role="tablist" aria-label="Zoho CRM module">
            {modules.map((item) => (
              <button
                key={item}
                role="tab"
                aria-selected={module === item}
                disabled={!config?.modules[item]}
                onClick={() => { if (item === module) { void refresh(); return; } if (module === "Accounts" && data) setAccountsForLookup(data.items); setData(null); setRefreshing(true); setError(""); setModule(item); setPage(1); setLocationFilter(""); setIndustry(""); setStorageType(""); }}
              >
                {labels[item]}
                {!config?.modules[item] && <small>Unavailable</small>}
              </button>
            ))}
          </div>
          <div className="geoview-filter-row">
            <label className="geoview-search"><Search size={16} /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Name or deal number" aria-label="Search CRM records" /></label>
            <input aria-label="Filter by location" value={locationFilter} disabled={module === "Deals"} title={module === "Deals" ? "A deal has no address of its own: filter Accounts instead" : undefined} onChange={(event) => { setLocationFilter(event.target.value); setPage(1); }} placeholder="Location" />
            <input aria-label="Filter by industry" value={industry} disabled={module !== "Accounts"} title={module !== "Accounts" ? "Industry is an Accounts field" : undefined} onChange={(event) => { setIndustry(event.target.value); setPage(1); }} placeholder="Industry" />
            <input aria-label="Filter by storage type" value={storageType} onChange={(event) => { setStorageType(event.target.value); setPage(1); }} placeholder="Storage type" />
            <Button variant="ghost" size="icon" aria-label="Refresh Zoho data" disabled={refreshing} onClick={() => void refresh()}><RefreshCw size={16} /></Button>
          </div>
          <div className="geoview-list-heading"><strong>{labels[module]}</strong><span>{refreshing ? "Loading…" : `${filtered.length} on this page`}</span></div>
          <div className="geoview-record-list">
            {busy || refreshing ? (
              <p className="geoview-loading" role="status"><RefreshCw size={14} /> Loading {labels[module]} from Zoho...</p>
            ) : !busy && !data?.items.length && !error && (
              <p className="geoview-empty">{config?.modules[module] ? "No records were returned from Zoho CRM." : config?.zoho_error || "Enable a read-only Zoho CRM records tool to load this module."}</p>
            )}
            {!refreshing && filtered.map((record) => (
              <article className="geoview-record" key={`${record.module}-${record.id}`}>
                <span className="geoview-record-mark"><Building2 size={17} /></span>
                <div className="geoview-record-content">
                  <strong>{record.name}</strong>
                  <span>{record.address || record.account_name || "No address in Zoho"}</span>
                  <small>{[record.industry, record.storage_type, record.deal_number && `Deal ${record.deal_number}`, record.stage].filter(Boolean).join(" · ") || "No industry or deal details"}</small>
                </div>
              </article>
            ))}
          </div>
          <footer className="geoview-pagination">
            <span>{refreshing ? "Loading..." : `Page ${page}${data?.has_more ? " · more records available" : " · end of list"}`}</span>
            <div><Button variant="outline" disabled={page <= 1 || refreshing} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button variant="outline" disabled={!data?.has_more || refreshing} onClick={() => setPage((value) => value + 1)}>Next</Button></div>
          </footer>
        </section>

        <div className="geoview-map-wrap">
          {config?.google_maps_api_key ? (
            <GeoMap apiKey={config.google_maps_api_key} records={refreshing ? [] : filtered} />
          ) : (
            <div className="geoview-map-missing"><MapPinned size={28} /><strong>Google map setup required</strong><span>The map and Google Places search will appear here after the server key is configured.</span></div>
          )}
        </div>
      </div>
      <p className="geoview-disclaimer">Zoho CRM records are read-only in GeoView. Google Maps address plotting is optional and uses the addresses shown on this page.</p>
    </main>
  );
}
