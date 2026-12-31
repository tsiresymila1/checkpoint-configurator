import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Plus } from "lucide-react";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { lite, type ProjectCard as Card } from "../api";
import { example, exampleTitles } from "../domain/example";
import { readSaved } from "../domain/saved";
import { written } from "../domain/summary";
import Tour, { useSeen } from "../tour";
import { HOME } from "../tour-stops";
import { isShareToken } from "../share";
import { browserStudy, forgetBrowserStudy } from "./browser-study";
import LinkImport from "./link-import";
import NewProject from "./new-project";
import ProjectCard from "./project-card";

const hash = () => decodeURIComponent(location.hash.replace(/^#/, ""));

/** The projects of the person signed in, the last changed first. */
export default function HomePage() {
  const { user } = useAuth(), navigate = useNavigate(), seen = useSeen();
  const [projects, setProjects] = useState<Card[]>(),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [creating, setCreating] = useState(false),
    [removing, setRemoving] = useState<Card>(),
    [busy, setBusy] = useState(false),
    [kept, setKept] = useState(browserStudy),
    [token, setToken] = useState(() => (isShareToken(hash()) ? hash() : ""));
  const load = () => lite.list().then(setProjects, (e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  /** Who opens a project has found the way: the bubbles of this page are over. */
  const open = (id: string) => { seen.add("home"); navigate(`/wizard-lite/p/${id}`); };
  /** One action at a time, with its failure said on the page. */
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try { await action(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const copy = (card: Card) => run(async () => {
    const state = readSaved((await lite.read(card.id)).state);
    if (!state) throw new Error("This project cannot be read.");
    await lite.create(written({ ...state, name: `${card.name} (copy)`.slice(0, 200) }, card));
    await load();
  });
  const showExample = () => run(async () => open((await lite.create(written(example(), exampleTitles))).id));
  const word = search.trim().toLowerCase(),
    shown = projects?.filter((p) => [p.name, p.customer, p.location].some((x) => x.toLowerCase().includes(word)));
  return (
    <>
      <div className="wl-title">
        <div><h1>My projects</h1><p>Welcome, {user!.name.split(" ")[0]}. Each project is saved in your account; Checkpoint sees it only when you send it.</p></div>
        <div className="flex flex-wrap gap-2"><Button data-tour="example" variant="outline" disabled={busy} onClick={() => void showExample()}>Open an example</Button><Button data-tour="new" onClick={() => setCreating(true)}><Plus size={16} /> New project</Button></div>
      </div>
      {projects && !creating && !token && !seen.has("home") && <Tour stops={HOME} onEnd={() => seen.add("home")} onSkipAll={seen.skipAll} />}
      {error && <p className="message error" role="alert">{error}</p>}
      {kept && (
        <div className="wl-notice" role="status">
          <p>A study named <b>{kept.name}</b> is still kept in this browser only.</p>
          <Button size="sm" disabled={busy} onClick={() => run(async () => { const made = await lite.create(written(kept, { customer: "", location: "" })); forgetBrowserStudy(); open(made.id); })}>Add it to my projects</Button>
          <Button size="sm" variant="ghost" onClick={() => setKept(undefined)}>Later</Button>
        </div>
      )}
      {!!projects?.length && <Input type="search" className="wl-search" aria-label="Search projects" placeholder="Search a name, customer or city" value={search} onChange={(e) => setSearch(e.target.value)} />}
      {!projects && !error && <p role="status" className="wl-empty">Loading your projects…</p>}
      {projects && !projects.length && (
        <div className="wl-empty"><h2>No project yet</h2><p>Start with a floor area or a sentence about the need. The rest is proposed step by step. The <Link to="/wizard-lite/guide">guide</Link> says what to ask the customer.</p><Button onClick={() => setCreating(true)}><Plus size={16} /> New project</Button></div>
      )}
      {!!projects?.length && !shown?.length && <p className="wl-empty">No project matches this search.</p>}
      <div className="wl-cards">{shown?.map((p) => <ProjectCard key={p.id} project={p} onCopy={() => void copy(p)} onDelete={() => setRemoving(p)} />)}</div>
      {creating && <NewProject onClose={() => setCreating(false)} onMade={open} />}
      {token && <LinkImport token={token} onClose={() => { setToken(""); history.replaceState(history.state, "", location.pathname); }} onMade={open} />}
      <ConfirmDialog open={!!removing} onOpenChange={() => setRemoving(undefined)} title="Delete this project?" busy={busy} destructive confirmLabel="Delete"
        description={`${removing?.name} is deleted for good${removing?.sent_at ? ", and the version you sent to Checkpoint with it" : ""}.`}
        onConfirm={() => void run(async () => { await lite.remove(removing!.id); setRemoving(undefined); await load(); })} />
    </>
  );
}
