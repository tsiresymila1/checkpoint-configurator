import StudyNumber from "@/StudyNumber";
import { buildingResult, type Building } from "@/warehouse-study";
import { proposeClearances, proposeGrid } from "../domain/building";
import Propose from "../propose";
import { fmt, type StepProps } from "./step";

/** The columns and the wall clearances: proposed, and changed only by the people who know theirs. */
export default function BuildingDetails({ saved, change, setStudy }: StepProps) {
  const { study: { building: b }, lite } = saved,
    g = buildingResult(b),
    clearances = proposeClearances(lite.industry);
  const set = (size: Partial<Building>) => setStudy((s) => ({ ...s, building: { ...s.building, ...size } }));
  const setGrid = (grid: Partial<Building>) =>
    change((s) => ({ ...s, study: { ...s.study, building: { ...s.study.building, ...grid } }, lite: { ...s.lite, confirmed: { ...s.lite.confirmed, grid: true } } }));
  return (
    <>
      <section>
        <h3>Columns</h3>
        <p className="study-note">
          {fmt(g.spacingY)} × {fmt(g.spacingX)} ft between columns{lite.confirmed.grid ? "." : lite.kind === "existing" ? ": assumed. Enter the real spacing under Customize." : ": proposed."}
        </p>
        {lite.kind === "new" && (
          <Propose label="Propose grid" propose={() => proposeGrid(b)} show={(v) => `${fmt(v.spacingY)} × ${fmt(v.spacingX)} ft`} onUse={setGrid} />
        )}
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
          <StudyNumber label="Column width" unit="in" value={b.columnWidth * 12} min={6} max={240} onChange={(v) => set({ columnWidth: v / 12 })} />
          <StudyNumber label="Column depth" unit="in" value={b.columnDepth * 12} min={6} max={240} onChange={(v) => set({ columnDepth: v / 12 })} />
          <StudyNumber label="Free around columns" unit="in" value={b.columnGap * 12} min={0} max={600} onChange={(v) => set({ columnGap: v / 12 })} />
        </div>
        <p className="study-note">The size of the columns is an assumption, to confirm with the builder.</p>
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
