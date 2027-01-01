import { useRef, useState } from "react";
import { CornerDownLeft, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { figuresOf, readWithAi } from "./ask-ai";
import { ask, askAll, type Asked } from "./domain/ask";
import { lostNumbers } from "./domain/numbers";
import type { Saved } from "./domain/types";
import { useMay } from "./features";

type Answer = { made?: Asked; byAi?: boolean; missed?: string[]; lost?: number[]; error?: string };

/** A line to type a change in plain words, at every step. It says what it understood, and waits for a yes. Plain rules read it first;
 *  what they cannot read goes to the AI, whose answer is read by the same rules. */
export default function AskBar({ saved, example, change }: { saved: Saved; example: string; change: (next: (s: Saved) => Saved) => void }) {
  const [text, setText] = useState(""),
    [answer, setAnswer] = useState<Answer | "reading">(),
    asked = useRef(0),
    ai = useMay()("ask_ai");
  const show = (next?: Answer | "reading") => { asked.current++; setAnswer(next); };
  const withAi = async () => {
    show("reading");
    const turn = asked.current;
    let next: Answer;
    try {
      const { phrases, not_possible } = await readWithAi(text, saved), { made, missed } = askAll(phrases, saved);
      next = { made, byAi: true, missed: [...missed, ...not_possible], lost: made && lostNumbers(text, phrases, figuresOf(saved)) };
    } catch (e) { next = { error: (e as Error).message }; }
    // The person may have typed something else, or closed, in the meantime.
    if (asked.current === turn) setAnswer(next);
  };
  const read = () => { const made = ask(text, saved); if (made) show({ made, lost: lostNumbers(text, made.says, figuresOf(saved)) }); else if (ai) void withAi(); else show({}); };
  const got = answer === "reading" ? undefined : answer;
  return (
    <div className="wl-ask">
      {answer && (
        <div role="status">
          {answer === "reading" && <p>Reading with AI…</p>}
          {got && (
            <div className="wl-ask-said">
              {got.made && <ul>{got.made.says.map((x) => <li key={x}>{x}</li>)}</ul>}
              {got.byAi && got.made && <small>Read by AI: check it before you apply it.</small>}
              {!!got.lost?.length && <small role="alert" className="wl-ask-lost">{got.byAi ? "Not found in this answer" : "Not read"}: {got.lost.join(", ")}. Check the figures above.</small>}
              {!!got.missed?.length && <small>Not understood, or not possible here: {got.missed.join("; ")}.</small>}
              {!got.made && <p>Nothing understood. Try for example: {example}</p>}
              {got.error && <small>{got.error}</small>}
            </div>
          )}
          {got?.made && <Button size="sm" onClick={() => { change(got.made!.apply); show(); setText(""); }}>Apply</Button>}
          {ai && got?.made && !got.byAi && <Button size="sm" variant="outline" onClick={() => void withAi()}><Sparkles size={14} /> Read with AI</Button>}
          <Button size="sm" variant="ghost" onClick={() => show()}>Close</Button>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim() && answer !== "reading") read(); }}>
        <input aria-label="Type a change" value={text} maxLength={500} placeholder={`Type a change: ${example}`} onChange={(e) => { setText(e.target.value); show(); }} />
        <button type="submit" aria-label="Read this change" disabled={!text.trim()}><CornerDownLeft size={16} /></button>
      </form>
    </div>
  );
}
