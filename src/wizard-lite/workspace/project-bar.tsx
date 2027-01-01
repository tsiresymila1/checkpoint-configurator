import { useState } from "react";
import { Link } from "react-router";
import { ArrowLeft, Check, CircleHelp, CloudOff, LoaderCircle, Send, Share2, SquarePen, TriangleAlert } from "lucide-react";
import FormDialog from "@/components/form-dialog";
import ThemeSwitch from "@/components/theme-switch";
import { Button } from "@/components/ui/button";
import type { Project } from "../api";
import { forShare } from "../domain/plan";
import { useMay } from "../features";
import AccountMenu from "../shell/account-menu";
import ProblemDialog from "./problem-dialog";
import SendDialog from "./send-dialog";
import ShareDialog from "./share-dialog";
import type { useAutosave } from "./use-autosave";

const SAVING = { saved: ["Saved", Check], saving: ["Saving…", LoaderCircle], offline: ["Not saved", CloudOff], conflict: ["Not saved", CloudOff] } as const;

export default function ProjectBar({ project, kept, onTour }: { project: Project; kept: ReturnType<typeof useAutosave>; onTour: () => void }) {
  const [open, setOpen] = useState<"send" | "share" | "details" | "problem">(),
    [sentAt, setSentAt] = useState(project.sent_at),
    may = useMay(),
    { saved, titles, state } = kept,
    [word, Icon] = SAVING[state];
  return (
    <>
      <header className="wl-bar">
        <Link to="/wizard-lite" className="wl-back"><ArrowLeft size={18} /><span>Projects</span></Link>
        <button type="button" className="wl-project" onClick={() => setOpen("details")} title="Change the name, the customer or the address">
          <strong>{saved.name}</strong><span>{[titles.customer, titles.location].filter(Boolean).join(", ") || "Add the customer"}</span><SquarePen size={14} aria-hidden="true" />
        </button>
        <span className="wl-saving" data-state={state} role="status"><Icon size={14} aria-hidden="true" />{word}</span>
        <div className="wl-bar-end">
          <Button variant="ghost" size="icon" aria-label="Show me around" title="Show me around" onClick={onTour}><CircleHelp size={16} /></Button>
          <ThemeSwitch />
          <Button variant="ghost" size="icon" aria-label="Report a problem" title="Report a problem" onClick={() => setOpen("problem")}><TriangleAlert size={16} /></Button>
          {may("share") && <Button variant="ghost" onClick={() => setOpen("share")}><Share2 size={15} /><span>Share</span></Button>}
          {may("send") && <Button className="wl-send" onClick={() => setOpen("send")}><Send size={15} /><span>Send to Checkpoint</span></Button>}
          <AccountMenu leaving={kept.flush} />
        </div>
      </header>
      {state === "conflict" && <div className="wl-notice" role="alert"><p>This project was changed in another window. Your last changes here are not saved.</p><Button size="sm" onClick={() => location.reload()}>Reload the project</Button></div>}
      {state === "offline" && <div className="wl-notice" role="alert"><p>{kept.why} Your changes stay on this screen; the save is tried again every few seconds.</p><Button size="sm" onClick={() => void kept.flush()}>Save now</Button></div>}
      {open === "details" && (
        <FormDialog title="Project details" submitLabel="Save" onClose={() => setOpen(undefined)}
          fields={[{ name: "name", label: "Project name", value: saved.name, required: true }, { name: "customer", label: "Customer", value: titles.customer }, { name: "location", label: "City or address", value: titles.location }]}
          onSubmit={async (v) => {
            const short = (text: string) => text.trim().slice(0, 200);
            kept.change({ ...saved, name: short(v.name) });
            kept.rename({ customer: short(v.customer), location: short(v.location) });
          }} />
      )}
      {open === "problem" && <ProblemDialog id={project.id} onClose={() => setOpen(undefined)} />}
      {open === "share" && <ShareDialog state={forShare(saved)} onClose={() => setOpen(undefined)} />}
      {open === "send" && <SendDialog id={project.id} saved={saved} sentAt={sentAt} save={kept.flush} onSent={setSentAt} onClose={() => setOpen(undefined)} />}
    </>
  );
}
