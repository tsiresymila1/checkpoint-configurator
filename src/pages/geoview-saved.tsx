import { useCallback, useEffect, useState } from "react";
import { FolderOpen, Save, Trash2, Users } from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { formatDistance, type Start, type Stop } from "./geoview-geo";
import type { RoutePlan } from "./geoview-plan";

type Saved = {
  id: string;
  name: string;
  owner: string;
  mine: boolean;
  shared: boolean;
  stops: number;
  summary: { distance_m: number; duration_s: number } | null;
};
type Full = Saved & {
  data: {
    start: Start | null;
    stops: Stop[];
    roundtrip: boolean;
    optimize: boolean;
  };
};

/** Saved routes: keep the plan, load it again, share it with the team. */
export function SavedRoutes({
  plan,
  summary,
  onLoaded,
}: {
  plan: RoutePlan;
  summary: { distance_m: number; duration_s: number } | null;
  onLoaded: (id: string | null) => void;
}) {
  const [list, setList] = useState<Saved[]>([]),
    [pick, setPick] = useState(""),
    [current, setCurrent] = useState<Saved | null>(null),
    [name, setName] = useState(""),
    [shared, setShared] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");

  const reload = useCallback(async () => {
    try {
      setList(await api<Saved[]>("/geo/routes"));
    } catch (e) {
      setMessage((e as Error).message);
    }
  }, []);
  useEffect(() => void reload(), [reload]);

  const body = () => ({
    name,
    shared,
    summary,
    data: {
      start: plan.start,
      stops: plan.stops,
      roundtrip: plan.roundtrip,
      optimize: plan.optimize,
    },
  });

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await task();
      await reload();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const load = () =>
    run(async () => {
      const route = await api<Full>(`/geo/routes/${pick}`);
      plan.setStart(route.data.start);
      plan.setStops(route.data.stops);
      plan.setRoundtrip(route.data.roundtrip);
      plan.setOptimize(route.data.optimize);
      setCurrent(route);
      setName(route.name);
      setShared(route.shared);
      onLoaded(route.id);
      setMessage(`Loaded "${route.name}".`);
    });

  const save = (asCopy: boolean) =>
    run(async () => {
      if (!name.trim()) throw new Error("Give the route a name.");
      if (!plan.stops.length) throw new Error("Add at least one stop first.");
      const update = current?.mine && !asCopy;
      const saved = await api<Saved>(
        update ? `/geo/routes/${current!.id}` : "/geo/routes",
        json(body(), update ? "PUT" : "POST"),
      );
      setCurrent(saved);
      setPick(saved.id);
      onLoaded(saved.id);
      setMessage(update ? "Route updated." : "Route saved.");
    });

  const remove = () =>
    run(async () => {
      if (!current?.mine) return;
      await api<void>(`/geo/routes/${current.id}`, { method: "DELETE" });
      setCurrent(null);
      setPick("");
      onLoaded(null);
      setMessage("Route deleted.");
    });

  return (
    <div className="geoview-saved">
      <div className="geoview-tools-row">
        <select className="geoview-field" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Saved routes">
          <option value="">{list.length ? "Saved routes…" : "No saved route yet"}</option>
          {list.map((route) => (
            <option key={route.id} value={route.id}>
              {route.name} · {route.stops} stop{route.stops === 1 ? "" : "s"}
              {route.summary ? ` · ${formatDistance(route.summary.distance_m)}` : ""}
              {route.shared ? (route.mine ? " · shared" : ` · by ${route.owner}`) : ""}
            </option>
          ))}
        </select>
        <Button variant="outline" disabled={!pick || busy} onClick={() => void load()}>
          <FolderOpen size={14} /> Load
        </Button>
      </div>
      <div className="geoview-tools-row">
        <input className="geoview-field" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Route name" aria-label="Route name" />
        <label className="geoview-tools-check">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          <Users size={13} /> Share with the team
        </label>
        <Button variant="outline" disabled={busy || !plan.stops.length} onClick={() => void save(false)}>
          <Save size={14} /> {current?.mine ? "Update" : "Save"}
        </Button>
        {current && (
          <Button variant="ghost" disabled={busy || !plan.stops.length} onClick={() => void save(true)}>
            Save as copy
          </Button>
        )}
        {current?.mine && (
          <Button variant="ghost" size="icon" aria-label="Delete this saved route" disabled={busy} onClick={() => void remove()}>
            <Trash2 size={14} />
          </Button>
        )}
      </div>
      {current && !current.mine && (
        <p className="geoview-tools-hint">
          Shared by {current.owner}: you can use it and save your own copy, but only they can change it.
        </p>
      )}
      {message && <p className="geoview-tools-hint" role="status">{message}</p>}
    </div>
  );
}
