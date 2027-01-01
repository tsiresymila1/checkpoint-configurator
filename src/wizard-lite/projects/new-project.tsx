import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { lite } from "../api";
import { ask } from "../domain/ask";
import { fresh } from "../domain/saved";
import { written } from "../domain/summary";
import type { BuildingKind } from "../domain/types";
import { KEEPING } from "../keeping";

/** Who the project is for, and what is already known. Every line but the name can wait. */
export default function NewProject({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const [kind, setKind] = useState<BuildingKind>("new"),
    [need, setNeed] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const read = need.trim() ? ask(need, fresh()) : undefined;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget), said = (name: string) => String(form.get(name) ?? "").trim();
    if (!said("name")) return setError("Give the project a name.");
    setBusy(true);
    setError("");
    try {
      const empty = fresh(), start = { ...empty, name: said("name"), lite: { ...empty.lite, kind } };
      onMade((await lite.create(written(read ? read.apply(start) : start, { customer: said("customer"), location: said("location") }))).id);
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-32px)] flex-col sm:max-w-[620px]">
        <DialogHeader><DialogTitle>New project</DialogTitle><DialogDescription>Only the name is needed. You can fill the rest later.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-col">
          <DialogBody className="wl-form">
            <label className="wl-wide">Project name<Input name="name" maxLength={200} autoFocus /></label>
            <label>Customer<Input name="customer" maxLength={200} /></label>
            <label>City or address<Input name="location" maxLength={200} /></label>
            <div className="wl-choice wl-wide" role="group" aria-label="New or existing building">
              {(["new", "existing"] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === "new" ? "New building" : "Existing building"}</button>)}
            </div>
            <label className="wl-wide">What you already know<Textarea rows={3} maxLength={1000} value={need} onChange={(e) => setNeed(e.target.value)} placeholder="300 x 200 ft, 32 ft clear, 8 dock doors, 3,000 positions, 40 x 48 pallets 60 in high" /></label>
            {read && <ul className="wl-understood wl-wide" aria-label="Understood">{read.says.map((x) => <li key={x}>{x}</li>)}</ul>}
            {need.trim() && !read && <p className="wl-wide text-sm text-muted-foreground">Nothing understood yet. Try an area, a height or a number of positions.</p>}
            <p className="wl-wide text-xs text-muted-foreground">{KEEPING.short}</p>
            {error && <p className="form-error wl-wide" role="alert">{error}</p>}
          </DialogBody>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button disabled={busy}>{busy ? "Creating…" : "Create project"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
