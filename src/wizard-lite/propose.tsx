import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Proposal } from "./domain/types";

/** The same button at every step: it says what it proposes and why, and changes nothing until it is accepted. A text alone says why there is
 *  nothing to propose. */
export default function Propose<T>({ label, propose, show, onUse }: { label: string; propose: () => Proposal<T> | string; show?: (values: T) => string; onUse: (values: T) => void }) {
  const [made, setMade] = useState<Proposal<T> | string | null>(null);
  if (!made) return <Button variant="outline" onClick={() => setMade(propose())}><Sparkles size={14} /> {label}</Button>;
  if (typeof made === "string")
    return (
      <div className="study-design-card wl-proposal" role="status">
        <p className="study-note">{made}</p>
        <Button variant="outline" onClick={() => setMade(null)}>Close</Button>
      </div>
    );
  return (
    <div className="study-design-card wl-proposal" role="status">
      {show && <strong>{show(made.values)}</strong>}
      <p className="study-note">{made.reason}</p>
      {!!made.missing.length && <p className="study-note">For a better proposal, give the {made.missing.join(", ")}.</p>}
      <div className="study-design-actions">
        <Button onClick={() => { onUse(made.values); setMade(null); }}>Use</Button>
        <Button variant="outline" onClick={() => setMade(null)}>Cancel</Button>
      </div>
    </div>
  );
}
