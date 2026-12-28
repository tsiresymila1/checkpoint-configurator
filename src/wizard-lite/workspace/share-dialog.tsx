import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Saved } from "../domain/types";
import { encodeShare } from "../share";

/** A link that carries an encrypted copy of the study to someone else who has a Lite account. */
export default function ShareDialog({ state, onClose }: { state: Saved; onClose: () => void }) {
  const [password, setPassword] = useState(""),
    [link, setLink] = useState(""),
    [copied, setCopied] = useState(false),
    field = useRef<HTMLInputElement>(null),
    study = useRef(state);
  // The link follows the password as it is typed; an older one is never left to copy.
  useEffect(() => {
    let stale = false;
    setLink("");
    setCopied(false);
    const timer = setTimeout(async () => {
      const token = await encodeShare(study.current, password);
      if (!stale) setLink(`${location.origin}/wizard-lite#${token}`);
    }, 250);
    return () => { stale = true; clearTimeout(timer); };
  }, [password]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share a copy</DialogTitle>
          <DialogDescription>The person signs in to Wizard Lite and gets their own copy of the study as it is now. The copy travels encrypted inside the link.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <label className="field-label">Password (optional)</label>
          <Input aria-label="Password (optional)" value={password} placeholder="Without one, any Lite account with the link can open it" onChange={(e) => setPassword(e.target.value)} />
          <label className="field-label" style={{ marginTop: 16 }}>Link</label>
          <div className="flex gap-2">
            <Input ref={field} aria-label="Link" readOnly value={link} onFocus={(e) => e.target.select()} />
            <Button disabled={!link} onClick={async () => { try { await navigator.clipboard.writeText(link); } catch { field.current?.select(); document.execCommand("copy"); } setCopied(true); }}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy"}</Button>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
