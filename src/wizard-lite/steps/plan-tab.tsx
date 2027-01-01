import { useEffect, useRef, useState } from "react";
import { CircleCheck, CircleHelp, FileUp, LoaderCircle, PencilLine, RefreshCw, SquareDashedMousePointer } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import StudyNumber from "@/StudyNumber";
import { doubts, hundredth } from "@/warehouse-ai";
import { fitBays, MOST_FEET, sayBays } from "@/warehouse-study";
import { complete, spacesOf } from "../domain/plan";
import type { PlanImportState } from "../use-plan-import";
import { fmt } from "./step";

/** Import a plan: the AI reads the whole page and the building is drawn. */
export default function PlanTab({ plan: p }: { plan: PlanImportState }) {
  const input = useRef<HTMLInputElement>(null), ai = !!p.models?.models.length;
  return (
    <>
      <input ref={input} type="file" hidden accept="application/pdf,image/png,image/jpeg,image/webp,.dxf,.dwg" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void p.load(f); }} />
      <Button variant={p.plan || p.page ? "outline" : "default"} disabled={!!p.busy || !p.models} onClick={() => input.current?.click()}><FileUp size={14} /> {p.busy === "file" ? "Opening…" : p.plan || p.page ? "Import another plan" : "Import a plan"}</Button>
      {!p.page && !p.plan && <p className="study-note">PDF, AutoCAD DXF, PNG or JPEG. {ai ? "The AI reads the page and draws the building here: walls, columns, dock doors, rooms, units. The page is sent to the AI model through the CPG Studio server, which does not keep it." : "No AI model is available to your account: you will draw a rectangle around the building, and its texts are read."}</p>}
      {(p.busy === "ai" || p.busy === "check") && <Reading since={p.started} checking={p.busy === "check"} onStop={p.stop} />}
      {p.note && <p role="status" className="study-note">{p.note}</p>}
      {p.error && <p role="alert" className="study-note study-bad">{p.error}</p>}
      {p.pages.count > 1 && p.page && !p.busy && <StudyNumber label={`Page (of ${p.pages.count})`} value={p.pages.at} min={1} max={p.pages.count} step={1} onChange={p.turnTo} />}
      {p.page && !p.busy && p.sheet && (
        <section>
          {p.chooseAgain && <Button onClick={p.chooseAgain}>Choose among the buildings read</Button>}
          {ai && (p.models?.models.length ?? 0) > 1 && <Select aria-label="AI model" value={p.model} onValueChange={p.setModel} options={p.models!.models} />}
          {ai && <Button onClick={() => void p.read()}><RefreshCw size={14} /> Read this page with AI</Button>}
          <p className="study-note"><SquareDashedMousePointer size={13} className="inline" /> {ai ? "Or drag a rectangle around a building on the page: its texts are read without AI." : "Drag a rectangle around the building on the page."}</p>
          {p.plan && <Button variant="ghost" onClick={p.closeSheet}>Back to the drawing</Button>}
        </section>
      )}
      {p.asked && <Sizes key={p.asked.ratio} plan={p} />}
      {p.waiting && (
        <div className="wl-reading" role="status">
          <div><strong>The check has corrections</strong><span>You changed the building in the meantime. Applying them draws it again from the plan, without your changes.</span></div>
          <Button size="sm" onClick={p.accept}>Apply</Button>
        </div>
      )}
      {p.plan && (!p.busy || p.busy === "check") && !p.sheet && <Drawn plan={p} />}
    </>
  );
}

function Reading({ since, checking, onStop }: { since: number; checking: boolean; onStop: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((now - since) / 1000));
  return (
    <div className="wl-reading" role="status">
      <LoaderCircle size={16} aria-hidden="true" />
      <div><strong>{checking ? "2 of 2 · Checking the drawing against the plan" : "1 of 2 · The AI is reading the plan"} · {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</strong><span>{checking ? "The drawing is laid over the enlarged plan and compared, point by point. What is wrong is corrected." : "One to three minutes for a plan with several buildings. Then the building is drawn, and checked."}</span></div>
      <Button size="sm" variant="outline" onClick={onStop}>{checking ? "Skip" : "Stop"}</Button>
    </div>
  );
}

/** The sizes of a building that are not written on its page. */
function Sizes({ plan: p }: { plan: PlanImportState }) {
  const { found, ratio } = p.asked!, [width, setWidth] = useState(found.width_ft ?? 0), [length, setLength] = useState(found.length_ft ?? 0);
  return (
    <section>
      <h3>Its size is not written on the page</h3>
      <div className="study-fields">
        <StudyNumber label="Left to right" unit="ft" value={width} min={50} max={MOST_FEET} onChange={(w) => { setWidth(w); if (ratio) setLength(hundredth(w / ratio)); }} />
        <StudyNumber label="Top to bottom" unit="ft" value={length} min={50} max={MOST_FEET} onChange={setLength} />
      </div>
      <Button disabled={!(width >= 50 && length >= 50)} onClick={() => void p.draw(found, 0, { width, length })}>Draw the building</Button>
    </section>
  );
}

function Drawn({ plan: p }: { plan: PlanImportState }) {
  const { found, chosen } = p.plan!, all = spacesOf(found), space = complete(all[chosen] ?? all[0], all),
    width = space.width_ft ?? 0, length = space.length_ft ?? 0,
    drive = (space.docks ?? []).filter((g) => g.kind === "drive_in").reduce((n, g) => n + g.doors, 0), written = space.drive_in_doors ?? drive,
    rows: [string, string | false | null | undefined][] = [
      ["Size", width && length ? `${fmt(width)} × ${fmt(length)} ft` : "Typed by hand"],
      ["Area written", space.area_sqft ? `${fmt(space.area_sqft)} sqft` : null],
      ["Clear height", space.clear_height_ft ? `${fmt(space.clear_height_ft)} ft` : "Not on the plan"],
      ["Bays, left to right", !!space.bays_x_ft?.length && !!fitBays(space.bays_x_ft, width) && `${sayBays(space.bays_x_ft)} ft`],
      ["Bays, top to bottom", !!space.bays_y_ft?.length && !!fitBays(space.bays_y_ft, length) && `${sayBays(space.bays_y_ft)} ft`],
      ["Dock doors", space.dock_doors ? String(space.dock_doors) : null],
      ["Drive-in doors", written ? `${written}${written === drive ? "" : `, ${drive} of them placed on the drawing`}` : null],
      ["Corners cut out", space.recesses?.length ? String(space.recesses.length) : null],
      ["Rooms", space.zones.map((z) => z.label || z.kind).join(", ") || null],
    ],
    warnings = p.page && width && length ? doubts(space, p.page, width, length) : [];
  return (
    <>
      {all.length > 1 && (
        <label className="study-field">
          <span>Building or unit to draw ({all.length} on the plan)</span>
          <Select aria-label="Building or unit" value={String(chosen)} onValueChange={(i) => void p.draw(found, Number(i))} options={all.map((s, i) => ({ value: String(i), label: `${s.name || (s.kind === "unit" ? "Unit" : "Building")}${s.area_sqft ? ` · ${fmt(s.area_sqft)} sqft` : ""}` }))} />
        </label>
      )}
      {!!p.siblings.length && <p className="study-note">Other buildings of this plan: {p.siblings.map((s, i) => <span key={s.id}>{i > 0 && ", "}<Link className="underline" to={`/wizard-lite/p/${s.id}`}>{s.name}</Link></span>)}.</p>}
      {warnings.map((text) => <p key={text} role="alert" className="study-note study-bad">{text}</p>)}
      <Checks plan={p} />
      <dl className="wl-facts">{rows.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {!!found.questions.length && <details className="wl-details" open><summary>To confirm ({found.questions.length})</summary><ul className="wl-next">{found.questions.map((q) => <li key={q}>{q}</li>)}</ul></details>}
      {!!found.facts?.length && <details className="wl-details"><summary>Everything else on the sheet ({found.facts.length})</summary><dl className="wl-facts">{found.facts.map((f) => <div key={f.label + f.value}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl></details>}
      {!!found.evidence.length && <details className="wl-details"><summary>Where the figures come from</summary><ul className="wl-next">{found.evidence.map((e) => <li key={e}>{e}</li>)}</ul></details>}
      {p.canCompare && <label className="study-design-check"><input type="checkbox" checked={p.compare} onChange={(e) => p.setCompare(e.target.checked)} /> Show the original under the drawing, to compare</label>}
      {p.page && <Button variant="outline" onClick={p.openSheet}>Open the page again</Button>}
      <p className="study-note">Read from a drawing: check the figures before you use them. Walls, columns, doors and areas can be changed.</p>
    </>
  );
}

const ICONS = { ok: CircleCheck, corrected: PencilLine, doubt: CircleHelp }, WORDS = { ok: "Checked", corrected: "Corrected", doubt: "To confirm" };

/** What the check said, what is left to confirm first. */
function Checks({ plan: p }: { plan: PlanImportState }) {
  const checks = p.plan!.checks, count = (r: "ok" | "corrected" | "doubt") => checks?.filter((c) => c.result === r).length ?? 0;
  if (p.busy === "check") return null;
  if (!checks) return p.page && p.models?.models.length ? <div className="wl-reading"><div><strong>Not checked against the plan</strong><span>A second look compares the drawing with the plan.</span></div><Button size="sm" variant="outline" onClick={p.check}>Check it</Button></div> : null;
  const line = (c: (typeof checks)[number], i: number) => { const Icon = ICONS[c.result]; return <li key={i} data-state={c.result}><Icon size={14} aria-label={WORDS[c.result]} /><div><strong>{c.what}</strong><span>{c.detail}</span></div></li>; };
  const open = checks.filter((c) => c.result !== "ok"), ok = checks.filter((c) => c.result === "ok");
  return (
    <section>
      <h3>Checked against the plan</h3>
      <p className="study-note">{count("ok")} points right, {count("corrected")} corrected, {count("doubt")} to confirm.</p>
      {!!open.length && <ul className="wl-plan-checks">{open.map(line)}</ul>}
      {!!ok.length && <details className="wl-details"><summary>The {ok.length} points that are right</summary><ul className="wl-plan-checks">{ok.map(line)}</ul></details>}
      {p.page && <Button variant="outline" onClick={p.check}>Check again</Button>}
    </section>
  );
}
