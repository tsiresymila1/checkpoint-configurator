import { useState } from "react";
import { Button } from "@/components/ui/button";
import { readNeed, type NeedResult } from "../domain/need";
import { readWithAi } from "../ask-ai";
import { withElevation } from "../domain/elevation";
import { useMay } from "../features";
import { fmt, type StepProps } from "./step";

/** The need in the person's own words. What was understood is shown first, and applied only when accepted. */
export default function DescribeNeed({ saved, change }: StepProps) {
  const [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [read, setRead] = useState<NeedResult | null>(null),
    mayAsk = useMay()("ask_ai"),
    now = saved.study.building.height,
    other = read?.height && Math.abs(read.height - now) > 0.1 ? Math.min(80, Math.max(10, read.height)) : undefined;
  const use = (height = now) => {
    change((s) => ({
      ...s,
      study: { ...s.study, building: { ...s.study.building, height }, products: read!.products.map((p) => withElevation(p, height)) },
      lite: { ...s.lite, operation: { ...s.lite.operation, ...(read!.target ? { targetPositions: read!.target } : {}) }, confirmed: { ...s.lite.confirmed, products: true } },
    }));
    setRead(null);
  };
  const ai = async () => {
    setBusy(true);
    setError("");
    try { setRead(readNeed((await readWithAi(text, saved)).phrases.join(", "), saved.study)); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section className="wl-describe">
      <label className="study-field">
        <span>Describe the pallets to store</span>
        <textarea rows={3} maxLength={1000} value={text} placeholder="4 levels high, 40 x 48 pallets, 60 in high, 2,000 lb, 3,000 positions" onChange={(e) => { setText(e.target.value); setRead(null); setError(""); }} />
      </label>
      {!read && <Button disabled={!text.trim()} onClick={() => setRead(readNeed(text, saved.study))}>Read this text</Button>}
      {read && (
        <div className="study-design-card" role="status">
          {read.understood.length ? <ul>{read.understood.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="study-note">Nothing was understood. Give a pallet size such as 40 x 48 x 60, a weight in lb and a number of positions.</p>}
          {!!read.ignored.length && <p className="study-note">Not understood: {read.ignored.join("; ")}.</p>}
          {other !== undefined && <p className="study-note">The text says {fmt(other)} ft of clear height; the building has {fmt(now)} ft. Which one is right?</p>}
          {error && <p role="alert" className="study-note study-bad">{error}</p>}
          <div className="study-design-actions">
            {(!!read.understood.length || other !== undefined) && <Button onClick={() => use()}>{other === undefined ? "Use" : `Keep ${fmt(now)} ft`}</Button>}
            {other !== undefined && <Button onClick={() => use(other)}>Use {fmt(other)} ft</Button>}
            {mayAsk && (!read.understood.length || !!read.ignored.length) && <Button variant="outline" disabled={busy} onClick={() => void ai()}>{busy ? "Reading…" : "Read with AI"}</Button>}
            <Button variant="outline" onClick={() => setRead(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </section>
  );
}
