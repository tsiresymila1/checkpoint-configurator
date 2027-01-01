import StudyNumber from "@/StudyNumber";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { buildingResult, fitBays, readBays, sayBays, type Building } from "@/warehouse-study";
import { proposeClearances, proposeGrid } from "../domain/building";
import { Select } from "@/components/ui/select";
import { proposeColumns, slabAdvice, slabCheck } from "../domain/slab";
import OptionalNumber from "../optional-number";
import Propose from "../propose";
import type { Slab } from "../domain/types";
import { fmt, type StepProps } from "./step";

const NONE = "unknown";
/** A list that starts with "I don't know": nothing has to be known. */
const known = (options: string[][]) => [{ value: NONE, label: "I don't know" }, ...options.map(([value, label]) => ({ value, label }))];

/** The columns and the wall clearances: proposed, and changed only by the people who know theirs. */
export default function BuildingDetails({ saved, change, setStudy, setLite }: StepProps) {
  const { study, lite } = saved, b = study.building,
    g = buildingResult(b),
    slab = slabCheck(study, lite.slab),
    advice = slabAdvice(study, lite.slab),
    clearances = proposeClearances(lite.industry);
  const set = (size: Partial<Building>) => setStudy((s) => ({ ...s, building: { ...s.building, ...size } }));
  const setSlab = (values: Partial<Slab>) => setLite({ slab: { ...lite.slab, ...values } });
  const setGrid = (grid: Partial<Building>) =>
    change((s) => ({ ...s, study: { ...s.study, building: { ...s.study.building, ...grid } }, lite: { ...s.lite, confirmed: { ...s.lite.confirmed, grid: true } } }));
  return (
    <>
      <section>
        <h3>Columns</h3>
        <p className="study-note">
          {fmt(g.spacingY)} × {fmt(g.spacingX)} ft between columns{g.unevenX || g.unevenY ? ", with other bays" : ""}{lite.confirmed.grid ? "." : lite.kind === "existing" ? ": assumed. Enter the real spacing under Customize." : ": proposed."}
        </p>
        {lite.kind === "new" && (
          <Propose label="Propose grid" propose={() => proposeGrid(b)} show={(v) => `${fmt(v.spacingY)} × ${fmt(v.spacingX)} ft`} onUse={setGrid} />
        )}
        <p className="study-note">{Math.round(b.columnWidth * 12)} × {Math.round(b.columnDepth * 12)} in each, with their protection.</p>
        <Propose key={b.height} label="Propose a column size" propose={() => proposeColumns(b.height)} show={(v) => `${v.columnWidth * 12} × ${v.columnDepth * 12} in`} onUse={set} />
      </section>
      <section>
        <h3>Floor slab</h3>
        <div className="study-fields">
          <OptionalNumber label="Thickness" unit="in" value={lite.slab.thickness} max={60} onChange={(thickness) => setSlab({ thickness })} />
          <label className="study-field"><span>Concrete<small>psi</small></span><Select aria-label="Strength of the concrete" value={String(lite.slab.strength ?? NONE)} onValueChange={(v) => setSlab({ strength: Number(v) || undefined })} options={known([3000, 3500, 4000, 4500, 5000].map((v) => [String(v), v.toLocaleString("en-CA")]))} /></label>
          <label className="study-field"><span>Laid on</span><Select aria-label="What carries the slab" value={lite.slab.support ?? NONE} onValueChange={(v) => setSlab({ support: (v === NONE ? undefined : v) as Slab["support"] })} options={known([["ground", "The ground"], ["suspended", "Piles, or a floor below"]])} /></label>
          <label className="study-field"><span>Ground</span><Select aria-label="Ground under the slab" value={lite.slab.ground ?? NONE} onValueChange={(v) => setSlab({ ground: (v === NONE ? undefined : v) as Slab["ground"] })} options={known([["clay", "Clay or silt"], ["sand", "Silty sand"], ["gravel", "Sand and gravel"]])} /></label>
          <OptionalNumber label="Most under one post" unit="lb" value={lite.slab.postLimit} max={1000000} onChange={(postLimit) => setSlab({ postLimit })} />
          <OptionalNumber label="Most per sqft" unit="lb" value={lite.slab.areaLimit} max={100000} onChange={(areaLimit) => setSlab({ areaLimit })} />
        </div>
        <p className="study-note">{slab.detail}.</p>
        {advice && <p className="study-note">{advice}</p>}
        <p className="study-note">With the limits the owner or an engineer gave, the load is compared with them instead. In every case an engineer confirms the slab: earthquake, forklifts and its condition are not counted here.</p>
      </section>
      {clearances && (
        <section>
          <h3>Wall clearances</h3>
          <Propose label="Propose clearances" propose={() => clearances} show={(v) => `${v.front * 12} in along every wall`} onUse={set} />
        </section>
      )}
      <details className="wl-details">
        <summary>Customize</summary>
        <h3>Column grid</h3>
        <div className="study-fields">
          <StudyNumber label="Spacing along the width" unit="ft" value={b.spacingY} min={10} max={b.width} onChange={(spacingY) => setGrid({ spacingY })} />
          <StudyNumber label="Spacing along the length" unit="ft" value={b.spacingX} min={10} max={b.length} onChange={(spacingX) => setGrid({ spacingX })} />
          <Bays label="Unequal bays along the width" size={b.width} bays={g.unevenY ? b.gridY : undefined} onChange={(gridY, spacingY) => setGrid({ gridY, spacingY })} />
          <Bays label="Unequal bays along the length" size={b.length} bays={g.unevenX ? b.gridX : undefined} onChange={(gridX, spacingX) => setGrid({ gridX, spacingX })} />
          <StudyNumber label="Column width" unit="in" value={b.columnWidth * 12} min={6} max={240} onChange={(v) => set({ columnWidth: v / 12 })} />
          <StudyNumber label="Column depth" unit="in" value={b.columnDepth * 12} min={6} max={240} onChange={(v) => set({ columnDepth: v / 12 })} />
          <StudyNumber label="Free around columns" unit="in" value={b.columnGap * 12} min={0} max={600} onChange={(v) => set({ columnGap: v / 12 })} />
        </div>
        <p className="study-note">The size of the columns is an assumption, to confirm with the builder.</p>
        <h3>Racks on the slab</h3>
        <div className="study-fields"><OptionalNumber label="Side of a base plate" unit="in" value={lite.slab.plate} max={24} onChange={(plate) => setSlab({ plate: plate || undefined })} /></div>
        <h3>Wall clearances</h3>
        <div className="study-fields">
          {(["front", "back", "left", "right"] as const).map((side) => (
            <StudyNumber key={side} label={side[0].toUpperCase() + side.slice(1)} unit="ft" value={b[side]} min={0} max={100} onChange={(v) => set({ [side]: v })} />
          ))}
        </div>
        {(g.usableLength <= 0 || g.usableWidth <= 0) && <p role="alert">These clearances leave no floor to use.</p>}
      </details>
    </>
  );
}

/** The bays of one side when they are not equal, typed as "57 + 6 x 42.17". */
function Bays({ label, size, bays, onChange }: { label: string; size: number; bays?: number[]; onChange: (bays: number[], usual: number) => void }) {
  const said = bays ? sayBays(bays) : "",
    [error, setError] = useState("");
  const read = (text: string) => {
    setError("");
    if (!text.trim() || text === said) return;
    const typed = readBays(text), fit = typed && fitBays(typed, size);
    if (fit) onChange(fit.bays, fit.usual);
    else setError(typed ? `These bays make ${fmt(typed.reduce((n, x) => n + x, 0))} ft, and this side is ${fmt(size)} ft.` : "Type the bays from wall to wall, such as 57 + 6 x 42.17.");
  };
  return (
    <label className="study-field wl-wide">
      <span>{label}<small>ft</small></span>
      <Input key={said} aria-label={label} placeholder="Equal bays. Or type them: 57 + 6 x 42.17" defaultValue={said} onBlur={(e) => read(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") read(e.currentTarget.value); }} />
      {error && <small role="alert">{error}</small>}
    </label>
  );
}
