import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarCheck,
  CalendarPlus,
  Crosshair,
  Download,
  ExternalLink,
  LocateFixed,
  Navigation,
  Route as RouteIcon,
  ScanSearch,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import type { Hit } from "./geoview-geocode";
import type { Engine } from "./geoview-engine";
import {
  formatDistance,
  formatDuration,
  formatKm,
  googleDirections,
  inOrder,
  routeCsv,
  within,
  type LatLng,
  type RouteAnswer,
  type Start,
  type Stop,
} from "./geoview-geo";
import { MAX_STOPS, type RoutePlan } from "./geoview-plan";
import { SavedRoutes } from "./geoview-saved";
import { VisitsPanel } from "./geoview-visit-views";
import { createVisits, moduleOf } from "./geoview-visits";
import type { CrmRecord } from "./geoview-types";

export type Located = {
  record: CrmRecord;
  lat: number;
  lng: number;
  precision?: "address" | "area";
};
/** Scanning every record of the list (all its pages), not only the visible page. */
export type ScanControl = {
  count: number | null;
  loading: number | null;
  start: () => void;
  cancel: () => void;
};
type Centre = LatLng & { label: string };
type Shown = {
  answer: RouteAnswer;
  sequence: (Start | Stop)[];
  roundtrip: boolean;
  sig: string;
};

const RADII = [5, 10, 25, 50, 100, 250];
export const stopKey = (record: CrmRecord) => `${record.module}-${record.id}`;
export const stopOf = (item: Located): Stop => ({
  key: stopKey(item.record),
  name: item.record.name,
  address: item.record.address,
  lat: item.lat,
  lng: item.lng,
});
const isStop = (point: Start | Stop): point is Stop => "key" in point;
const signature = (points: LatLng[], optimize: boolean, roundtrip: boolean) =>
  JSON.stringify([
    points.map((p) => [p.lat.toFixed(5), p.lng.toFixed(5)]),
    optimize,
    roundtrip,
  ]);

/** Radius search and route planning under the map. It works on the CRM addresses already placed on the
 * map (the plotted ones), so plot them first. */
export function GeoTools({
  engine,
  located,
  lastHit,
  plan,
  scan,
  ensurePlotted,
  requestPick,
  onSelect,
}: {
  engine: Engine | null;
  located: Located[];
  lastHit: Hit | null;
  plan: RoutePlan;
  scan: ScanControl | null;
  ensurePlotted: () => void;
  requestPick: (handler: ((at: LatLng) => void) | null) => void;
  onSelect: (record: CrmRecord, at: Located) => void;
}) {
  const [tab, setTab] = useState<"nearby" | "route" | "visits">("nearby"),
    [routeId, setRouteId] = useState<string | null>(null),
    [visitDate, setVisitDate] = useState(""),
    [visitsToken, setVisitsToken] = useState(0),
    [centre, setCentre] = useState<Centre | null>(null),
    [radius, setRadius] = useState(25),
    [picking, setPicking] = useState<"centre" | "start" | null>(null),
    [note, setNote] = useState(""),
    [calculating, setCalculating] = useState(false),
    [shown, setShown] = useState<Shown | null>(null);

  const nearby = useMemo(
    () => (centre ? within(located, centre, radius) : []),
    [located, centre, radius],
  );
  const inRoute = useMemo(() => new Set(plan.stops.map((s) => s.key)), [plan.stops]);
  const sent: (Start | Stop)[] = useMemo(
    () => [...(plan.start ? [plan.start] : []), ...plan.stops],
    [plan.start, plan.stops],
  );
  const current = signature(sent, plan.optimize, plan.roundtrip);
  // A route that no longer matches the stops or options is out of date: it is taken off the map.
  const route = shown && shown.sig === current ? shown : null;

  useEffect(() => {
    engine?.setArea(centre ? { lat: centre.lat, lng: centre.lng, km: radius } : null);
  }, [engine, centre, radius]);

  useEffect(() => {
    if (!engine) return;
    if (!route) return engine.showRoute(null);
    let stop = 0;
    engine.showRoute({
      path: route.answer.path,
      stops: route.sequence.map((point) => ({
        lat: point.lat,
        lng: point.lng,
        label: isStop(point) ? String(++stop) : "S",
      })),
    });
    return () => engine.showRoute(null);
  }, [engine, route]);

  useEffect(() => () => requestPick(null), [requestPick]);

  function pickOnMap(target: "centre" | "start") {
    if (picking === target) {
      requestPick(null);
      return setPicking(null);
    }
    setNote("");
    setPicking(target);
    requestPick((at) => {
      setPicking(null);
      if (target === "centre") chooseCentre({ ...at, label: "Point on the map" });
      else plan.setStart({ ...at, label: "Point on the map" });
    });
  }

  function chooseCentre(next: Centre) {
    setCentre(next);
    setTab("nearby");
    setNote("");
    ensurePlotted();
  }

  function locate(apply: (point: Centre) => void) {
    if (!navigator.geolocation)
      return setNote("This browser cannot share your location.");
    setNote("Asking for your location…");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setNote("");
        apply({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          label: "My location",
        });
      },
      () => setNote("Your location is unavailable or was refused."),
      { timeout: 10000 },
    );
  }

  async function calculate() {
    if (sent.length < 2)
      return setNote("Add at least two points: a start and a stop, or two stops.");
    setCalculating(true);
    setNote("Calculating the route…");
    try {
      const answer = await api<RouteAnswer>(
        "/geo/route",
        json({
          points: sent.map((p) => ({ lat: p.lat, lng: p.lng })),
          optimize: plan.optimize,
          roundtrip: plan.roundtrip,
        }),
      );
      const sequence = inOrder(sent, answer.order);
      const ordered = sequence.filter(isStop);
      if (plan.optimize) plan.setStops(ordered);
      const after = plan.start ? [plan.start, ...ordered] : ordered;
      setShown({
        answer,
        sequence,
        roundtrip: plan.roundtrip,
        sig: signature(after, plan.optimize, plan.roundtrip),
      });
      setNote("");
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setCalculating(false);
    }
  }

  function download() {
    if (!route) return;
    const rows = route.sequence.map((point, i) => ({
      name: isStop(point) ? point.name : point.label,
      address: isStop(point) ? point.address : "",
      km: i ? formatDistance(route.answer.legs[i - 1]?.distance_m ?? 0) : "",
      minutes: i ? Math.round((route.answer.legs[i - 1]?.duration_s ?? 0) / 60) : undefined,
    }));
    const url = URL.createObjectURL(
      new Blob([routeCsv(rows)], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "route.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const google = route ? googleDirections(route.sequence, route.roundtrip) : null;
  let stopNumber = 0;
  const canUseSearched = lastHit
    ? ({ lat: lastHit.lat, lng: lastHit.lng, label: lastHit.label.split(",")[0] } as Centre)
    : null;

  return (
    <section className="geoview-tools" aria-label="Nearby records and routes">
      <div className="geoview-tools-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "nearby"} onClick={() => setTab("nearby")}>
          <Crosshair size={14} /> Nearby
        </button>
        <button role="tab" aria-selected={tab === "route"} onClick={() => setTab("route")}>
          <RouteIcon size={14} /> Route{plan.stops.length ? ` (${plan.stops.length})` : ""}
        </button>
        <button role="tab" aria-selected={tab === "visits"} onClick={() => setTab("visits")}>
          <CalendarCheck size={14} /> Visits
        </button>
      </div>

      {tab === "visits" ? (
        <VisitsPanel token={visitsToken} />
      ) : tab === "nearby" ? (
        <div className="geoview-tools-body">
          <div className="geoview-tools-row">
            <Button variant="outline" aria-pressed={picking === "centre"} onClick={() => pickOnMap("centre")}>
              <Crosshair size={15} /> {picking === "centre" ? "Click the map…" : "Pick a point on the map"}
            </Button>
            <Button variant="outline" onClick={() => locate(chooseCentre)}>
              <LocateFixed size={15} /> My location
            </Button>
            {canUseSearched && (
              <Button variant="outline" onClick={() => chooseCentre(canUseSearched)}>
                <Search size={15} /> Searched place
              </Button>
            )}
            <label className="geoview-tools-radius">
              Radius
              <select value={radius} onChange={(e) => setRadius(Number(e.target.value))} aria-label="Radius in kilometres">
                {RADII.map((km) => (
                  <option key={km} value={km}>{km} km</option>
                ))}
              </select>
            </label>
            {centre && (
              <Button variant="ghost" onClick={() => setCentre(null)} aria-label="Clear the search point">
                <X size={15} /> Clear
              </Button>
            )}
          </div>
          {scan && (
            <div className="geoview-tools-row">
              {scan.loading === null ? (
                <Button variant="outline" onClick={scan.start}>
                  <ScanSearch size={15} />
                  {scan.count === null ? "Scan all records" : `Scan again (${scan.count} loaded)`}
                </Button>
              ) : (
                <>
                  <span className="geoview-tools-start">Loading records… {scan.loading}</span>
                  <Button variant="ghost" onClick={scan.cancel}>
                    <X size={15} /> Cancel
                  </Button>
                </>
              )}
              <span className="geoview-tools-hint">
                Looks at every record of the list (all pages, up to 400), not only the visible one. Each address is
                located once, then kept for everybody.
              </span>
            </div>
          )}
          {!centre ? (
            <p className="geoview-tools-hint">
              Pick a point, your location or a searched place to list the CRM records around it, nearest
              first. It looks at the addresses placed on the map (the visible page of records).
            </p>
          ) : (
            <>
              <p className="geoview-tools-hint">
                <strong>{nearby.length}</strong> of {located.length} placed record{located.length === 1 ? "" : "s"} within{" "}
                {radius} km of {centre.label}.
                {located.length === 0 && " Placing the addresses…"}
              </p>
              {nearby.length > 0 && (
                <div className="geoview-tools-actions">
                  <Button
                    variant="outline"
                    onClick={() => {
                      plan.add(nearby.map(stopOf));
                      setTab("route");
                    }}
                  >
                    <RouteIcon size={15} /> Add all to the route
                  </Button>
                </div>
              )}
              <ul className="geoview-tools-list">
                {nearby.map((item) => (
                  <li key={stopKey(item.record)}>
                    <button className="geoview-tools-name" onClick={() => onSelect(item.record, item)}>
                      <strong>{item.record.name}</strong>
                      <span>{item.record.address}</span>
                    </button>
                    <em>{formatKm(item.km)}</em>
                    <Button
                      variant="outline"
                      disabled={inRoute.has(stopKey(item.record))}
                      onClick={() => plan.add([stopOf(item)])}
                    >
                      {inRoute.has(stopKey(item.record)) ? "In route" : "Add to route"}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : (
        <div className="geoview-tools-body">
          <SavedRoutes
            plan={plan}
            summary={route ? { distance_m: route.answer.distance_m, duration_s: route.answer.duration_s } : null}
            onLoaded={(id) => {
              setRouteId(id);
              setShown(null);
            }}
          />
          <div className="geoview-tools-row">
            <span className="geoview-tools-start">
              <Navigation size={14} /> Start:{" "}
              <strong>{plan.start ? plan.start.label : "first stop"}</strong>
            </span>
            <Button variant="outline" aria-pressed={picking === "start"} onClick={() => pickOnMap("start")}>
              <Crosshair size={15} /> {picking === "start" ? "Click the map…" : "Pick on the map"}
            </Button>
            <Button variant="outline" onClick={() => locate((p) => plan.setStart(p))}>
              <LocateFixed size={15} /> My location
            </Button>
            {canUseSearched && (
              <Button variant="outline" onClick={() => plan.setStart(canUseSearched)}>
                <Search size={15} /> Searched place
              </Button>
            )}
            {plan.start && (
              <Button variant="ghost" onClick={() => plan.setStart(null)} aria-label="Remove the start">
                <X size={15} />
              </Button>
            )}
          </div>
          <div className="geoview-tools-row">
            <label className="geoview-tools-check">
              <input type="checkbox" checked={plan.optimize} onChange={(e) => plan.setOptimize(e.target.checked)} />
              Best order
            </label>
            <label className="geoview-tools-check">
              <input type="checkbox" checked={plan.roundtrip} onChange={(e) => plan.setRoundtrip(e.target.checked)} />
              Return to the start
            </label>
            <Button disabled={calculating || sent.length < 2} onClick={() => void calculate()}>
              <RouteIcon size={15} /> {calculating ? "Calculating…" : route ? "Recalculate" : "Calculate route"}
            </Button>
            {plan.stops.length > 0 && (
              <Button variant="ghost" onClick={plan.clear}>
                <Trash2 size={15} /> Clear stops
              </Button>
            )}
          </div>

          {plan.stops.length === 0 ? (
            <p className="geoview-tools-hint">
              No stops yet. Add records from the Nearby list or from a record&apos;s panel on the map (up to{" "}
              {MAX_STOPS}).
            </p>
          ) : route ? (
            <>
              <p className="geoview-tools-total">
                <strong>{formatDistance(route.answer.distance_m)}</strong> ·{" "}
                <strong>{formatDuration(route.answer.duration_s)}</strong> by car, {route.sequence.length} points
                {route.roundtrip ? ", back to the start" : ""}
              </p>
              <ol className="geoview-tools-list geoview-tools-steps">
                {route.sequence.map((point, i) => {
                  const leg = route.answer.legs[i];
                  const label = isStop(point) ? ++stopNumber : "S";
                  return (
                    <li key={`${i}-${isStop(point) ? point.key : "start"}`}>
                      <span className="geoview-tools-badge">{label}</span>
                      <span className="geoview-tools-name">
                        <strong>{isStop(point) ? point.name : point.label}</strong>
                        <span>{isStop(point) ? point.address : "Start"}</span>
                      </span>
                      <em>{leg ? `→ ${formatDistance(leg.distance_m)} · ${formatDuration(leg.duration_s)}` : ""}</em>
                      {isStop(point) && (
                        <Button variant="ghost" size="icon" aria-label={`Remove ${point.name}`} onClick={() => plan.remove(point.key)}>
                          <X size={14} />
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ol>
              <div className="geoview-tools-actions">
                {google && (
                  <a className="geoview-tools-link" href={google.url} target="_blank" rel="noreferrer noopener">
                    Open in Google Maps <ExternalLink size={13} />
                  </a>
                )}
                <Button variant="outline" onClick={download}>
                  <Download size={15} /> Download CSV
                </Button>
              </div>
              {google && google.used < route.sequence.length + (route.roundtrip ? 1 : 0) && (
                <p className="geoview-tools-hint">
                  Google Maps takes up to 11 points in a link: it opens the first {google.used}. The CSV has them all.
                </p>
              )}
              <p className="geoview-tools-hint">
                A planning aid: car speeds from OpenStreetMap road data, without traffic.
              </p>
            </>
          ) : (
            <ol className="geoview-tools-list geoview-tools-steps">
              {plan.stops.map((stop, i) => (
                <li key={stop.key}>
                  <span className="geoview-tools-badge">{i + 1}</span>
                  <span className="geoview-tools-name">
                    <strong>{stop.name}</strong>
                    <span>{stop.address}</span>
                  </span>
                  <Button variant="ghost" size="icon" aria-label={`Move ${stop.name} up`} disabled={i === 0} onClick={() => plan.move(stop.key, -1)}>
                    <ArrowUp size={14} />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Move ${stop.name} down`} disabled={i === plan.stops.length - 1} onClick={() => plan.move(stop.key, 1)}>
                    <ArrowDown size={14} />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${stop.name}`} onClick={() => plan.remove(stop.key)}>
                    <X size={14} />
                  </Button>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {tab === "route" && plan.stops.length > 0 && (
        <div className="geoview-tools-row geoview-tools-plan">
          <CalendarPlus size={14} />
          <span className="geoview-tools-hint">Plan a visit to each stop on</span>
          <input className="geoview-field" type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} aria-label="Date of the visits" />
          <Button
            variant="outline"
            disabled={!visitDate}
            onClick={async () => {
              try {
                await createVisits(
                  plan.stops.map((stop) => ({
                    record_key: stop.key,
                    module: moduleOf(stop.key),
                    record_name: stop.name,
                    address: stop.address,
                    lat: stop.lat,
                    lng: stop.lng,
                    planned_for: visitDate,
                    ...(routeId ? { route_id: routeId } : {}),
                  })),
                );
                setVisitsToken((n) => n + 1);
                setTab("visits");
                setNote("");
              } catch (e) {
                setNote((e as Error).message);
              }
            }}
          >
            Plan {plan.stops.length} visit{plan.stops.length === 1 ? "" : "s"}
          </Button>
        </div>
      )}
      {note && (
        <p className="geoview-tools-note" role="status">
          {note}
        </p>
      )}
    </section>
  );
}
