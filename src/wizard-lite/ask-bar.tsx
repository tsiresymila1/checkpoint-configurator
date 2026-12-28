import { useState } from "react";
import { CornerDownLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ask, type Asked } from "./domain/ask";
import type { Saved } from "./domain/types";

/** A line to type a change in plain words, at every step. It says what it understood, and waits for a yes. */
export default function AskBar({ saved, example, change }: { saved: Saved; example: string; change: (next: (s: Saved) => Saved) => void }) {
  const [text, setText] = useState(""),
    [made, setMade] = useState<Asked | "nothing">();
  const clear = () => { setMade(undefined); setText(""); };
  return (
    <div className="wl-ask">
      {made && (
        <div role="status">
          {made === "nothing" ? <p>Nothing understood. Try for example: {example}</p> : <ul>{made.says.map((x) => <li key={x}>{x}</li>)}</ul>}
          {made !== "nothing" && <Button size="sm" onClick={() => { change(made.apply); clear(); }}>Apply</Button>}
          <Button size="sm" variant="ghost" onClick={() => setMade(undefined)}>Close</Button>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) setMade(ask(text, saved) ?? "nothing"); }}>
        <input aria-label="Type a change" value={text} maxLength={500} placeholder={`Type a change: ${example}`} onChange={(e) => { setText(e.target.value); setMade(undefined); }} />
        <button type="submit" aria-label="Read this change" disabled={!text.trim()}><CornerDownLeft size={16} /></button>
      </form>
    </div>
  );
}
