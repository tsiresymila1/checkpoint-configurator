import { useEffect, useMemo, useState } from "react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Building2, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { GeoMap, type LocateState } from "./geoview-map";
import { GeoDetail, GeoPlaceDetail } from "./geoview-detail";
import { Dock, PanelHead, type Panel, type Tool } from "./geoview-panel";
import { useRoutePlan } from "./geoview-plan";
import { stopKey } from "./geoview-tools";
import type { CrmRecord, Module, Place } from "./geoview-types";
import "./geoview.css";

type GeoConfig = {
  tile_url: string;
  tile_attribution: string;
  google_maps_key: string;
  modules: Record<Module, boolean>;
  zoho_error: string;
};
type Page = { items: CrmRecord[]; page: number; has_more: boolean };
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
    [selected, setSelected] = useState<{ record: CrmRecord; lat: number; lng: number; precision?: "address" | "area" } | null>(null),
    [place, setPlace] = useState<Place | null>(null),
    plan = useRoutePlan(),
    [panel, setPanel] = useState<Panel | null>(() =>
      window.matchMedia("(max-width: 800px)").matches ? null : "records",
    ),
    [toolTab, setToolTab] = useState<Tool>("nearby"),
    [tall, setTall] = useState(false),
    [picking, setPicking] = useState(false),
    [filtersOpen, setFiltersOpen] = useState(false),
    [focus, setFocus] = useState<{ record: CrmRecord } | null>(null),
    [locations, setLocations] = useState<Record<string, LocateState>>({}),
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
          account_type: deal.account_type || account.account_type,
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

  // Every record of the current list (all its pages, up to 400), for the radius search and routes.
  async function loadAll(progress: (count: number) => void, signal: AbortSignal) {
    const all: CrmRecord[] = [];
    for (let next = 1; next <= 16; next++) {
      const result = await api<Page>(recordsUrl(module, next, filters), { signal });
      all.push(...result.items);
      progress(all.length);
      if (!result.has_more) break;
    }
    return all;
  }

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

  function focusRecord(record: CrmRecord) {
    setFocus({ record });
    // On a phone the sheet covers the map: close it so the place can be seen.
    if (window.matchMedia("(max-width: 800px)").matches) setPanel(null);
  }
  function openTool(tab: Tool) {
    setToolTab(tab);
    setPanel(tab);
  }
  function choosePanel(next: Panel | null) {
    if (next && next !== "records") setToolTab(next);
    setPanel(next);
  }

  const head = (title: string) => (
    <PanelHead
      title={title}
      tall={tall}
      onTall={() => setTall((value) => !value)}
      onClose={() => setPanel(null)}
      onSwipe={(direction) => {
        if (!window.matchMedia("(max-width: 800px)").matches) return;
        if (direction === "up") setTall(true);
        else if (tall) setTall(false);
        else setPanel(null);
      }}
    />
  );
  const toolsOpen = panel !== null && panel !== "records";

  return (
    <main className="geoview-page">
      <header className="geoview-heading">
        <div>
          <p className="geoview-kicker">CPG Studio · CRM intelligence</p>
          <h1>CPG GeoView</h1>
        </div>
        <span className="geoview-connected"><span /> Zoho account data</span>
      </header>

      {config?.zoho_error && <div className="geoview-notice" role="alert"><strong>Zoho connection unavailable.</strong><span>{config.zoho_error}</span></div>}
      {error && <p className="geoview-error" role="alert">{error}</p>}

      <div className={`geoview-workspace${panel ? " has-panel" : ""}${tall ? " is-tall" : ""}${picking ? " is-picking" : ""}`}>
        <div className="geoview-map-wrap">
          <GeoMap
            records={refreshing ? [] : filtered}
            tileUrl={config?.tile_url || undefined}
            attribution={config?.tile_attribution || undefined}
            googleKey={config?.google_maps_key || undefined}
            plan={plan}
            recordsKey={`${module}|${page}|${query}|${locationFilter}|${industry}|${storageType}`}
            loadAll={module === "Deals" ? undefined : loadAll}
            tab={toolTab}
            onTab={openTool}
            toolsOpen={toolsOpen}
            head={head}
            onPicking={setPicking}
            focus={focus}
            onLocate={(record, state) => setLocations((now) => ({ ...now, [`${record.module}-${record.id}`]: state }))}
            onSelect={(record, at) => { setPlace(null); setSelected({ record, ...at }); }}
            onSelectPlace={(item) => { setSelected(null); setPlace(item); }}
          />
        </div>

        <section className="geoview-results" hidden={panel !== "records"} aria-label="CRM records">
          {head("CRM records")}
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
            <Button variant="ghost" size="icon" className="geoview-filter-toggle" aria-label="Filters" aria-pressed={filtersOpen} onClick={() => setFiltersOpen((value) => !value)}><SlidersHorizontal size={16} /></Button>
            <div className="geoview-filter-more" data-open={filtersOpen}>
              <input aria-label="Filter by location" value={locationFilter} disabled={module === "Deals"} title={module === "Deals" ? "A deal has no address of its own: filter Accounts instead" : undefined} onChange={(event) => { setLocationFilter(event.target.value); setPage(1); }} placeholder="Location" />
              <input aria-label="Filter by industry" value={industry} disabled={module !== "Accounts"} title={module !== "Accounts" ? "Industry is an Accounts field" : undefined} onChange={(event) => { setIndustry(event.target.value); setPage(1); }} placeholder="Industry" />
              <input aria-label="Filter by storage type" value={storageType} onChange={(event) => { setStorageType(event.target.value); setPage(1); }} placeholder="Storage type" />
            </div>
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
              <article
                className="geoview-record"
                key={`${record.module}-${record.id}`}
                role="button"
                tabIndex={0}
                title="Show on the map"
                onClick={() => focusRecord(record)}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); focusRecord(record); } }}
              >
                <span className="geoview-record-mark"><Building2 size={17} /></span>
                <div className="geoview-record-content">
                  <strong>{record.name}</strong>
                  <span>{record.address || record.account_name || "No address in Zoho"}</span>
                  {(() => {
                    const state = locations[`${record.module}-${record.id}`];
                    const flag = state === "notfound" ? "Address not found" : state === "none" ? (record.module === "Deals" ? "No address (uses its account's)" : "No address in Zoho") : state === "approximate" ? "Approximate location" : "";
                    return flag ? <em className="geoview-record-flag" data-state={state}>{flag}</em> : null;
                  })()}
                  <small>{[record.industry, record.storage_type, record.deal_number && `Deal ${record.deal_number}`, record.stage].filter(Boolean).join(" · ") || "No industry or deal details"}</small>
                </div>
              </article>
            ))}
          </div>
          <footer className="geoview-pagination">
            <span>{refreshing ? "Loading..." : `Page ${page}${data?.has_more ? " · more records available" : " · end of list"}`}</span>
            <div><Button variant="outline" disabled={page <= 1 || refreshing} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button variant="outline" disabled={!data?.has_more || refreshing} onClick={() => setPage((value) => value + 1)}>Next</Button></div>
          </footer>
          <p className="geoview-disclaimer">Zoho CRM records are read-only in GeoView. Address plotting is optional: it looks up the addresses shown on this page with OpenStreetMap.</p>
        </section>

        <Dock panel={panel} routeCount={plan.stops.length} onChoose={choosePanel} />
      </div>
      <GeoDetail
        selected={selected}
        deals={dealsForAccounts}
        routeKeys={new Set(plan.stops.map((s) => s.key))}
        onAddStop={(record, at) =>
          plan.add([{ key: stopKey(record), name: record.name, address: record.address, ...at }])
        }
        onClose={() => setSelected(null)}
      />
      <GeoPlaceDetail place={place} onClose={() => setPlace(null)} />
    </main>
  );
}
