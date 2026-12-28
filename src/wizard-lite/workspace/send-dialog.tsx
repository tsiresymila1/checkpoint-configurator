import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { lite } from "../api";
import type { Saved } from "../domain/types";
import { verdict } from "../domain/verdict";
import { day } from "../projects/project-card";

/** The study goes to the Checkpoint team as it is now. What is still open is said before, not after. */
export default function SendDialog({ id, saved, sentAt, save, onSent, onClose }: { id: string; saved: Saved; sentAt: number | null; save: () => Promise<boolean>; onSent: (at: number | null) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [error, setError] = useState(""),
    v = verdict(saved.study, saved.lite, []),
    open = v.checks.filter((c) => c.state !== "ok");
  const send = async () => {
    setBusy(true);
    setError("");
    try {
      // The server sends what it holds: it must hold the last change first.
      if (!(await save())) throw new Error("The last changes are not saved yet. Try again once the project says Saved.");
      onSent((await lite.send(id)).sent_at);
      setDone(true);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{done ? "Study sent" : "Send this study to Checkpoint?"}</DialogTitle>
          <DialogDescription>{done ? "The Checkpoint team can now open it. Send it again after a change to give them the new version." : `The team receives a copy as it is now.${sentAt ? ` You last sent it on ${day(sentAt)}; this replaces that version.` : " Until then, only you can see it."}`}</DialogDescription>
        </DialogHeader>
        {!done && (
          <DialogBody>
            <p><b>{v.title}</b></p>
            {!!open.length && <><p className="mt-3 text-sm">Still open, for Checkpoint to look at:</p><ul className="wl-next">{open.map((c) => <li key={c.label}>{c.label}: {c.detail}</li>)}</ul></>}
            {error && <p className="form-error mt-3" role="alert">{error}</p>}
          </DialogBody>
        )}
        <DialogFooter>
          {done ? <Button onClick={onClose}>Close</Button> : <><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={() => void send()}>{busy ? "Sending…" : "Send"}</Button></>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
