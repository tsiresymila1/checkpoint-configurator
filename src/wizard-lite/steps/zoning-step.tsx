import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import StudyNumber from "@/StudyNumber";
import { zoneColors } from "@/WarehouseZones";
import type { Zone, ZoneKind } from "@/warehouse-study";
import { addZone, areas, fitZone, overlaps, proposeZones, zoneNames } from "../domain/zones";
import Propose from "../propose";
import { fmt, type StepProps } from "./step";

export default function ZoningStep({ saved, change, selected, onSelect }: StepProps & { selected: string | null; onSelect: (id: string | null) => void }) {
  const { study, lite } = saved,
    b = study.building,
    zones = study.zones ?? [],
    zone = zones.find((z) => z.id === selected);
  const set = (next: Zone[]) => change((s) => ({ ...s, study: { ...s.study, zones: next }, lite: { ...s.lite, confirmed: { ...s.lite.confirmed, zones: true } } }));
  const edit = (values: Partial<Zone>) => zone && set(zones.map((z) => (z.id === zone.id ? fitZone({ ...z, ...values }, b) : z)));
  const add = (kind: ZoneKind) => {
    const next = addZone(kind, zones, b);
    if (next) (set([...zones, next]), onSelect(next.id));
  };
  return (
    <>
      <p className="study-note">Where each activity goes. Drag an area in 3D or on the plan to move it, or its corner on the plan to resize it. The rest of the floor is for storage.</p>
      <Propose label="Propose zoning" propose={() => proposeZones(b, lite.operation)} onUse={(next) => { set(next); onSelect(null); }} />
      {overlaps(zones).map(([a, c]) => <p key={a.id + c.id} role="alert">{a.name} overlaps {c.name}.</p>)}
      <table className="study-table wl-areas">
        <thead><tr><th>Area</th><th>sqft</th><th>%</th></tr></thead>
        <tbody>
          {areas(b, zones).map((a) => (
            <tr key={a.id} aria-selected={a.id === selected}>
              <td>
                <i style={{ background: a.kind === "storage" ? "#eef1f2" : zoneColors[a.kind] }} />
                {a.kind === "storage" ? a.name : <button type="button" onClick={() => onSelect(a.id)}>{a.name}</button>}
              </td>
              <td>{fmt(Math.round(a.sqft))}</td>
              <td>{a.percent.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="study-field">
        <span>Add an area</span>
        <Select aria-label="Add an area" value="" onValueChange={(kind) => kind && add(kind as ZoneKind)} options={[{ value: "", label: "Choose…" }, ...Object.entries(zoneNames).map(([value, label]) => ({ value, label }))]} />
      </label>
      {zone && (
        <section className="study-design-card" aria-label="Selected area">
          <label className="study-field"><span>Name</span><Input aria-label="Name of the area" maxLength={40} value={zone.name} onChange={(e) => edit({ name: e.target.value })} /></label>
          <div className="study-fields">
            <StudyNumber label="Area width" unit="ft" value={zone.width} min={4} max={b.width} onChange={(width) => edit({ width })} />
            <StudyNumber label="Area length" unit="ft" value={zone.length} min={4} max={b.length} onChange={(length) => edit({ length })} />
          </div>
          <Button variant="outline" onClick={() => { set(zones.filter((z) => z.id !== zone.id)); onSelect(null); }}><Trash2 size={14} /> Remove this area</Button>
        </section>
      )}
    </>
  );
}
