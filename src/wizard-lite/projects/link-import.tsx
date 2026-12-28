import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { lite } from "../api";
import { readSaved } from "../domain/saved";
import { written } from "../domain/summary";
import type { Saved } from "../domain/types";
import { decodeShare, needsPassword } from "../share";

/** A study received by link: opened in the browser, and copied into the projects only on a yes. */
export default function LinkImport({ token, onClose, onMade }: { token: string; onClose: () => void; onMade: (id: string) => void }) {
  const locked = needsPassword(token),
    [password, setPassword] = useState(""),
    [study, setStudy] = useState<Saved>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const read = useCallback(async (word = "") => {
    try {
      const found = readSaved(await decodeShare(token, word));
      if (!found) throw new Error();
      setError("");
      setStudy(found);
    } catch { setError(needsPassword(token) ? "That password does not open this link." : "This link is damaged or incomplete."); }
  }, [token]);
  useEffect(() => { if (!locked) void read(); }, [locked, read]);
  const add = async () => {
    setBusy(true);
    try { onMade((await lite.create(written(study!, { customer: "", location: "" }))).id); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{study ? "Add this study to your projects?" : locked ? "This study is protected" : "Opening the study"}</DialogTitle>
          <DialogDescription>{study ? `You get your own copy of "${study.name}". The one of the sender does not change.` : locked ? "Enter the password you were given." : "Decrypting in your browser…"}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); void (study ? add() : read(password)); }}>
          <DialogBody>
            {locked && !study && <Input type="password" autoFocus aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} />}
            {error && <p className="form-error" role="alert">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Close</Button>
            {(study || locked) && <Button disabled={busy}>{study ? "Add to my projects" : "Open"}</Button>}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
