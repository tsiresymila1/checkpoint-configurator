import { useEffect, useMemo, useState } from "react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Building2, RefreshCw, Search, SlidersHorizontal, Sparkles, User } from "lucide-react";
import { GeoMap, type LocateState } from "./geoview-map";
import { GeoDetail, GeoPlaceDetail } from "./geoview-detail";
import { dealNumbersByAccount, filterRecords, useAllRecords } from "./geoview-data";
import { isPlaceholderAddress } from "./geoview-geo";
import { dealStatus } from "./geoview-status";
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
const modules: Module[] = ["Deals", "Accounts", "Vendors"];
const labels: Record<Module, string> = {
  Accounts: "Accounts",
  Deals: "Deals",
  Vendors: "Vendors / Partners",
};
type Repair = { state: "idle" | "running" | "done" | "error"; total: number; done: number; repaired: number; failed: number; error: string };
const noRepair: Repair = { state: "idle", total: 0, done: 0, repaired: 0, failed: 0, error: "" };
// The list shows the records a page at a time, but all of them are read once and drawn on the map.
const PAGE_SIZE = 25;

export default function GeoViewPage() {
  const [config, setConfig] = useState<GeoConfig | null>(null),
    [module, setModule] = useState<Module>("Deals"),
    [page, setPage] = useState(1),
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
    [repair, setRepair] = useState<Repair>(noRepair),
    [replot, setReplot] = useState(0),
    [busy, setBusy] = useState(true),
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

  // Every record of every module is read once by the server (in the background) and kept there: the list
  // pages through them and the map draws them all, so "around this point" sees the whole CRM.
  const [accountsAll, reloadAccounts] = useAllRecords("Accounts", !!config?.modules.Accounts),
    [dealsAll, reloadDeals] = useAllRecords("Deals", !!config?.modules.Deals),
    [vendorsAll, reloadVendors] = useAllRecords("Vendors", !!config?.modules.Vendors);
  const current = { Accounts: accountsAll, Deals: dealsAll, Vendors: vendorsAll }[module];
  const reload = { Accounts: reloadAccounts, Deals: reloadDeals, Vendors: reloadVendors }[module];
  const loading = current.status === "loading";

  const dealNumbers = useMemo(() => dealNumbersByAccount(dealsAll.items), [dealsAll.items]);
  const records = useMemo(() => {
    if (module !== "Accounts") return current.items;
    // An account shows the numbers of its deals.
    return current.items.map((account) => {
      const numbers = new Set([
        ...(dealNumbers.get(`id:${account.id}`) ?? []),
        ...(dealNumbers.get(`name:${account.name.trim().toLocaleLowerCase()}`) ?? []),
      ]);
      return numbers.size ? { ...account, deal_number: [...numbers].join(", ") } : account;
    });
  }, [module, current.items, dealNumbers]);
  // The addresses the map service could not place (or only roughly) can be repaired by the AI.
  const repairable = useMemo(() => {
    const found = new Map<string, string>();
    for (const record of records) {
      const state = locations[`${record.module}-${record.id}`];
      if ((state === "notfound" || state === "approximate") && record.address && !isPlaceholderAddress(record.address))
        if (!found.has(record.address)) found.set(record.address, record.name);
    }
    return [...found].map(([address, name]) => ({ address, name }));
  }, [records, locations]);

  useEffect(() => {
    if (repair.state !== "running") return;
    let live = true;
    const timer = window.setInterval(() => {
      void api<Repair>("/geo/geocode/repair").then((now) => {
        if (!live) return;
        setRepair(now);
        if (now.state !== "running") setReplot((n) => n + 1);
      }).catch(() => undefined);
    }, 3000);
    return () => { live = false; window.clearInterval(timer); };
  }, [repair.state]);

  useEffect(() => {
    void api<Repair>("/geo/geocode/repair").then((now) => now.state === "running" && setRepair(now)).catch(() => undefined);
  }, []);

  async function startRepair() {
    setError("");
    try {
      const answer = await api<{ started: boolean; queued: number; skipped: number }>(
        "/geo/geocode/repair",
        json({ items: repairable.slice(0, 300) }),
      );
      if (!answer.started) {
        setRepair({ ...noRepair, state: "done" });
        return;
      }
      setRepair({ ...noRepair, state: "running", total: answer.queued });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const filtered = useMemo(
    () => filterRecords(records, filters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, query, locationFilter, industry, storageType],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)),
    shownPage = Math.min(page, pages),
    pageItems = filtered.slice((shownPage - 1) * PAGE_SIZE, shownPage * PAGE_SIZE);

  const shownError = error || (current.status === "error" ? current.error : "");
  const readingNote = loading
    ? `Reading ${labels[module]} from Zoho… ${current.loaded} so far`
    : current.truncated
      ? `Some ${labels[module]} could not be reached in Zoho: the list is not complete.`
      : "";

  async function refresh() {
    setError("");
    try {
      const latest = await api<GeoConfig>("/projects/sources/zoho/geoview?fresh=true");
      setConfig(latest);
      if (!latest.modules[module]) {
        setError(latest.zoho_error || `The ${labels[module]} read-only tool is not available in Zoho MCP.`);
        return;
      }
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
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
      {shownError && <p className="geoview-error" role="alert">{shownError}</p>}

      <div className={`geoview-workspace${panel ? " has-panel" : ""}${tall ? " is-tall" : ""}${picking ? " is-picking" : ""}`}>
        <div className="geoview-map-wrap">
          <GeoMap
            records={loading ? [] : filtered}
            tileUrl={config?.tile_url || undefined}
            attribution={config?.tile_attribution || undefined}
            googleKey={config?.google_maps_key || undefined}
            plan={plan}
            loading={readingNote}
            tab={toolTab}
            onTab={openTool}
            toolsOpen={toolsOpen}
            head={head}
            onPicking={setPicking}
            focus={focus}
            replot={replot}
            onLocate={(entries) => setLocations((now) => {
              const next = { ...now };
              for (const [record, state] of entries) next[`${record.module}-${record.id}`] = state;
              return next;
            })}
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
                onClick={() => { if (item === module) { void refresh(); return; } setError(""); setModule(item); setPage(1); setLocationFilter(""); setIndustry(""); setStorageType(""); }}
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
              <input aria-label="Filter by location" value={locationFilter} onChange={(event) => { setLocationFilter(event.target.value); setPage(1); }} placeholder="Location" />
              <input aria-label="Filter by industry" value={industry} disabled={module === "Vendors"} title={module === "Vendors" ? "Industry is an Accounts field" : undefined} onChange={(event) => { setIndustry(event.target.value); setPage(1); }} placeholder="Industry" />
              <input aria-label="Filter by storage type" value={storageType} onChange={(event) => { setStorageType(event.target.value); setPage(1); }} placeholder="Storage type" />
            </div>
            <Button variant="ghost" size="icon" aria-label="Read the CRM again" disabled={loading} onClick={() => void refresh()}><RefreshCw size={16} /></Button>
          </div>
          <div className="geoview-list-heading"><strong>{labels[module]}</strong><span>{loading ? `${filtered.length} read so far…` : `${filtered.length}${filtered.length === records.length ? "" : ` of ${records.length}`} records`}</span></div>
          {(repair.state !== "idle" || repairable.length > 0) && (
            <div className="geoview-repair" role="status" data-state={repair.state}>
              {repair.state === "running" ? (
                <span><Sparkles size={14} /> The AI is repairing addresses: {repair.done} of {repair.total}…</span>
              ) : repair.state === "error" ? (
                <span>{repair.error || "The repair stopped."}</span>
              ) : repair.state === "done" ? (
                <span>{repair.total ? `${repair.repaired} repaired, ${repair.failed} could not be repaired.` : "The AI already tried these addresses."}</span>
              ) : (
                <span>{repairable.length} address{repairable.length === 1 ? "" : "es"} not found or approximate</span>
              )}
              {repair.state !== "running" && repairable.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => void startRepair()}><Sparkles size={14} /> Repair with AI</Button>
              )}
            </div>
          )}
          <div className="geoview-record-list">
            {busy || loading ? (
              <p className="geoview-loading" role="status"><RefreshCw size={14} /> Reading {labels[module]} from Zoho… {current.loaded ? `${current.loaded} so far` : ""}</p>
            ) : null}
            {!busy && !loading && !pageItems.length && !shownError && (
              <p className="geoview-empty">{!config?.modules[module] ? config?.zoho_error || "Enable a read-only Zoho CRM records tool to load this module." : records.length ? "No record matches these filters." : "No records were returned from Zoho CRM."}</p>
            )}
            {pageItems.map((record) => (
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
                    const flag = record.address && isPlaceholderAddress(record.address) ? "Address to be defined (TBD)" : state === "notfound" ? "Address not found" : state === "none" ? "No address in Zoho" : state === "approximate" ? "Approximate location" : !record.address ? (record.module === "Deals" ? "No address (nor its account)" : "No address in Zoho") : "";
                    return flag ? <em className="geoview-record-flag" data-state={state === "approximate" ? "approximate" : "problem"}>{flag}</em> : null;
                  })()}
                  {record.module === "Deals" ? (
                    <span className="geoview-record-meta">
                      {record.stage && <span className={`geoview-stage geoview-stage-${dealStatus(record.stage).key}`}>{record.stage}</span>}
                      {record.owner && <span className="geoview-record-owner"><User size={11} /> {record.owner}</span>}
                      {record.deal_number && <small>Deal {record.deal_number}</small>}
                      {[record.industry, record.storage_type].filter(Boolean).map((text) => <small key={text}>{text}</small>)}
                    </span>
                  ) : (
                    <small>{[record.industry, record.storage_type, record.deal_number && `Deal ${record.deal_number}`].filter(Boolean).join(" · ") || "No industry or deal details"}</small>
                  )}
                </div>
              </article>
            ))}
          </div>
          <footer className="geoview-pagination">
            <span>{`Page ${shownPage} of ${pages}${loading ? " (still reading)" : ""}`}</span>
            <div><Button variant="outline" disabled={shownPage <= 1} onClick={() => setPage(shownPage - 1)}>Previous</Button><Button variant="outline" disabled={shownPage >= pages} onClick={() => setPage(shownPage + 1)}>Next</Button></div>
          </footer>
          <p className="geoview-disclaimer">Zoho CRM records are read-only in GeoView. The whole list is read once and drawn on the map; each address is located once with OpenStreetMap, then kept for everybody.</p>
        </section>

        <Dock panel={panel} routeCount={plan.stops.length} onChoose={choosePanel} />
      </div>
      <GeoDetail
        selected={selected}
        deals={dealsAll.items}
        accounts={accountsAll.items}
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
