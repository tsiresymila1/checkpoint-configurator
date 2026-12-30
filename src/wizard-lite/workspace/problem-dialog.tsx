import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { lite } from "../api";

/** Something wrong in the tool, told to Checkpoint with the number of the project. */
export default function ProblemDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return setError("Say what went wrong.");
    setBusy(true);
    setError("");
    try { await lite.reportProblem(id, text.trim()); setDone(true); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{done ? "Problem reported" : "Report a problem"}</DialogTitle>
          <DialogDescription>{done ? "Thank you. The Checkpoint team can now read it." : "Checkpoint receives your message, your name and the name and number of this project. The study itself stays yours until you send it."}</DialogDescription>
        </DialogHeader>
        {done ? <DialogFooter><Button onClick={onClose}>Close</Button></DialogFooter> : (
          <form onSubmit={(e) => void submit(e)}>
            <DialogBody>
              <label className="grid gap-2 text-sm">What went wrong<Textarea rows={5} maxLength={2000} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="What you did, what you expected, and what you saw" /></label>
              <p className="mt-3 text-xs text-muted-foreground">Project number: {id}</p>
              {error && <p className="form-error mt-3" role="alert">{error}</p>}
            </DialogBody>
            <DialogFooter className="mt-6">
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
              <Button disabled={busy}>{busy ? "Sending…" : "Send the report"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
