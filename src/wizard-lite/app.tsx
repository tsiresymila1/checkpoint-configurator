import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Lock, RotateCcw, Share2 } from "lucide-react";
import WarehouseStudy from "@/WarehouseStudy";
import CpgBrand from "@/components/cpg-brand";
import ThemeSwitch from "@/components/theme-switch";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { newStudy, type Study } from "@/warehouse-study";
import { newBudget, type Budget } from "@/warehouse-budget";
import { decodeShare, encodeShare, isShareToken, needsPassword } from "./share";
import { UNDERLAY_KEY } from "@/warehouse-underlay";

/** The whole study: what is saved in this browser and what travels, encrypted, in a share link. */
type Saved = { v: 1; name: string; study: Study; budget: Budget };
const KEY = "warehouse-wizard-lite";
const liteStudy = (): Study => { const s = newStudy(); return { ...s, building: { ...s.building, length: 350, width: 220 } }; };
const fresh = (): Saved => ({ v: 1, name: "My warehouse", study: liteStudy(), budget: newBudget() });
const valid = (raw: any): raw is Saved => raw?.v === 1 && raw.study?.version === 1 && Array.isArray(raw.study.products) && !!raw.study.building;
const load = (): Saved => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    return valid(raw) ? { ...fresh(), ...raw } : fresh();
  } catch {
    return fresh();
  }
};
/** What a link carries, to tell whether two studies are the same one. The rows are drawn again from the rest. */
const signature = (s: Saved) => JSON.stringify([s.name, { ...s.study, rows: undefined, rowsKey: undefined }, s.budget]);
const LINKED = "warehouse-wizard-lite-linked";
/** The study of this browser, only if there is one: nothing to lose otherwise. */
const kept = (): Saved | null => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    return valid(raw) ? { ...fresh(), ...raw } : null;
  } catch {
    return null;
  }
};
const hashToken = () => decodeURIComponent(location.hash.replace(/^#/, ""));

/** Warehouse Wizard Lite: the WH Wizard of CPG Studio, on its own. No sign-in, no project, no server. */
export default function App() {
  const [saved, setSaved] = useState<Saved | null>(() => (isShareToken(hashToken()) ? null : load()));
  const [epoch, setEpoch] = useState(0);
  const [token, setToken] = useState(() => (isShareToken(hashToken()) ? hashToken() : ""));
  const [error, setError] = useState("");
  const [share, setShare] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [incoming, setIncoming] = useState<Saved | null>(null);
  // The study the last link copied holds: the reminder stays until it matches what is on screen.
  const [linked, setLinked] = useState(() => { try { return localStorage.getItem(LINKED) ?? ""; } catch { return ""; } });
  const [later, setLater] = useState(false);
  const remember = useCallback((s: Saved) => {
    const value = signature(s);
    setLinked(value);
    try { localStorage.setItem(LINKED, value); } catch { /* The reminder returns at the next visit. */ }
  }, []);
  const current = useRef<Saved | null>(saved);
  current.current = saved ?? current.current;

  const persist = useCallback((change: Partial<Saved>) => {
    const next = { ...(current.current ?? fresh()), ...change } as Saved;
    current.current = next;
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* A private window keeps the study in memory only. */ }
    setSaved((s) => (s ? next : s));
  }, []);
  // Another study starts without the plan imported for the previous one.
  const replace = (next: Saved) => { try { localStorage.removeItem(UNDERLAY_KEY); } catch { /* Nothing was kept. */ } current.current = next; setSaved(next); setEpoch((n) => n + 1); persist(next); };

  const leaveLink = () => {
    setIncoming(null);
    setToken("");
    history.replaceState(null, "", location.pathname + location.search);
  };
  /** The study of a link becomes the one of this browser; the link already holds it. */
  const take = (next: Saved) => { replace(next); remember(next); leaveLink(); };
  const keepMine = () => { const mine = load(); current.current = mine; setSaved(mine); setEpoch((n) => n + 1); leaveLink(); };

  // Stable: the share window builds its link again when this changes.
  const getState = useCallback(() => current.current ?? fresh(), []);
  const open = useCallback(async (value: string, password = "") => {
    try {
      const raw = await decodeShare(value, password);
      if (!valid(raw)) throw new Error("Not a study.");
      const next: Saved = { ...fresh(), ...raw },
        mine = kept();
      setError("");
      // Another study is already here: it is not erased without a word.
      if (mine && signature(mine) !== signature(next)) return setIncoming(next);
      take(next);
    } catch {
      setError(needsPassword(value) ? "That password does not open this link." : "This link is damaged or incomplete.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (token && !needsPassword(token)) void open(token); }, [token, open]);
  useEffect(() => {
    const onHash = () => { const t = hashToken(); if (isShareToken(t)) { setSaved(null); setToken(t); } };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  return (
    <div className="app-shell tools-layout wl-standalone">
      <style>{".wl-standalone{--tool-sidebar-width:0px}.wl-standalone .brand{width:auto}.wl-reminder{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:8px 12px 0;padding:8px 12px;border:1px solid #258f89;border-radius:6px;background:color-mix(in srgb,#258f89 10%,transparent);font-size:13px}.wl-reminder span{flex:1;min-width:220px}.wl-name{max-width:280px;height:34px}.wl-brand-dark,[data-theme=dark] .wl-brand-light{display:none}[data-theme=dark] .wl-brand-dark{display:inline}[data-theme=dark] .wl-standalone .studio-appbar .brand .cpg-brand,[data-theme=dark] .wl-standalone .studio-appbar .brand .cpg-wordmark,[data-theme=dark] .wl-standalone .studio-appbar .brand .cpg-wordmark>span{color:#fff}"}</style>
      <header className="app-header studio-appbar">
        <span className="brand" aria-label="CPG Studio"><span className="wl-brand-light"><CpgBrand /></span><span className="wl-brand-dark"><CpgBrand inverse /></span></span>
        <div className="appbar-context">
          {saved && <Input className="wl-name" aria-label="Project name" value={saved.name} onChange={(e) => { const name = e.target.value; setSaved((s) => (s ? { ...s, name } : s)); persist({ name }); }} />}
        </div>
        <div className="header-actions">
          <ThemeSwitch />
          <Button variant="outline" className="appbar-share" disabled={!saved} onClick={() => setConfirmNew(true)}><RotateCcw size={15} /><span>New</span></Button>
          <Button variant="outline" className="appbar-share" disabled={!saved} onClick={() => setShare(true)}><Share2 size={15} /><span>Share</span></Button>
        </div>
      </header>
      <main>
        {saved && !later && signature(saved) !== linked && (
          <div className="wl-reminder" role="status">
            <span>{linked ? "Your study has changed since your last link. Save a new link to keep these changes." : "Your study is saved in this browser only. Save your link to find it again, here or on another device."}</span>
            <Button size="sm" onClick={() => setShare(true)}><Share2 size={14} /> Save my link</Button>
            <Button size="sm" variant="ghost" onClick={() => setLater(true)}>Later</Button>
          </div>
        )}
        {saved && (
          <WarehouseStudy
            key={epoch}
            name={saved.name}
            initialSettings={saved.study}
            onChange={(study) => persist({ study })}
            canBudget
            design
            layoutFirst
            title="WH Wizard Lite"
            initialBudget={saved.budget}
            onBudgetChange={(budget) => persist({ budget })}
          />
        )}
      </main>
      <Gate open={!saved && !incoming} token={token} error={error} onOpen={open} onNew={() => { setToken(""); setError(""); history.replaceState(null, "", location.pathname); replace(fresh()); }} />
      <ConfirmDialog open={!!incoming} onOpenChange={(o) => { if (!o && incoming) keepMine(); }} title="Replace the study in this browser?" description={`This link opens "${incoming?.name ?? ""}". It takes the place of the study kept here, which is erased. To keep yours, cancel and save its link first.`} confirmLabel="Open the shared study" destructive onConfirm={() => { if (incoming) take(incoming); }} />
      {share && <ShareDialog onCopied={remember} getState={getState} onClose={() => setShare(false)} />}
      <ConfirmDialog open={confirmNew} onOpenChange={setConfirmNew} title="Start a new study?" description="The study in this browser is erased. Share it first if you want to keep it." confirmLabel="Start a new study" destructive onConfirm={() => replace(fresh())} />
    </div>
  );
}

function Gate({ open, token, error, onOpen, onNew }: { open: boolean; token: string; error: string; onOpen: (t: string, p?: string) => void; onNew: () => void }) {
  const [password, setPassword] = useState("");
  const locked = needsPassword(token);
  return (
    <Dialog open={open}>
      <DialogContent showCloseButton={false} onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle><Lock size={18} style={{ display: "inline", marginRight: 8 }} />{locked ? "This study is protected" : error ? "The link cannot be opened" : "Opening the study"}</DialogTitle>
          <DialogDescription>{locked ? "Enter the password you were given." : error || "Decrypting in your browser…"}</DialogDescription>
        </DialogHeader>
        {locked && (
          <form onSubmit={(e) => { e.preventDefault(); onOpen(token, password); }}>
            <DialogBody>
              <Input type="password" autoFocus aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
              {error && <p role="alert" style={{ color: "#a33434", fontSize: 12 }}>{error}</p>}
            </DialogBody>
            <DialogFooter><Button type="submit">Open</Button></DialogFooter>
          </form>
        )}
        {!locked && error && <DialogFooter><Button onClick={onNew}>Start a new study</Button></DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

function ShareDialog({ getState, onClose, onCopied }: { getState: () => Saved; onClose: () => void; onCopied: (s: Saved) => void }) {
  const [password, setPassword] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  // The link follows the password as it is typed; an older one is never left to copy.
  useEffect(() => {
    let stale = false;
    setLink("");
    setCopied(false);
    const timer = setTimeout(async () => {
      const token = await encodeShare(getState(), password);
      if (!stale) setLink(`${location.origin}${location.pathname}#${token}`);
    }, 250);
    return () => { stale = true; clearTimeout(timer); };
  }, [password, getState]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share this study</DialogTitle>
          <DialogDescription>The study is encrypted in your browser and travels inside the link. Nothing is stored on a server, and Checkpoint cannot read it.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <label className="field-label">Password (optional)</label>
          <Input value={password} placeholder="Without one, anyone with the link can open it" onChange={(e) => setPassword(e.target.value)} />
          <label className="field-label" style={{ marginTop: 16 }}>Link</label>
          <div style={{ display: "flex", gap: 8 }}>
            <Input ref={field} readOnly value={link} onFocus={(e) => e.target.select()} />
            <Button disabled={!link} onClick={async () => { try { await navigator.clipboard.writeText(link); } catch { field.current?.select(); document.execCommand("copy"); } setCopied(true); onCopied(getState()); }}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy"}</Button>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
