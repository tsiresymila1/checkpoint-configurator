import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { ArrowLeft, Copy, Warehouse } from "lucide-react";
import WorkspaceLoader from "@/components/workspace-loader";
import { Button } from "@/components/ui/button";
import { api, json } from "@/api";
import { isStaff, useAuth } from "@/features/auth/auth-provider";
import { lite, type Received } from "../api";
import { readSaved } from "../domain/saved";
import { written } from "../domain/summary";
import { toWizard } from "../domain/to-wizard";
import type { Saved } from "../domain/types";
import { day } from "../projects/project-card";
import AccountMenu from "../shell/account-menu";
import Wizard from "../wizard";
import { Missing } from "./project-page";

/** A study received by the team. It opens with every tool, but only a copy can be saved. */
export default function ReceivedProjectPage() {
  const staff = isStaff(useAuth().user!), navigate = useNavigate(), { projectId = "" } = useParams(),
    [received, setReceived] = useState<Received>(),
    [saved, setSaved] = useState<Saved>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (staff) lite.readReceived(projectId).then((r) => { const state = readSaved(r.state); if (state) (setReceived(r), setSaved(state)); else setError("This study cannot be read."); }, (e: Error) => setError(e.message));
  }, [staff, projectId]);
  if (!staff) return <Navigate to="/wizard-lite" replace />;
  if (error && !received) return <Missing text={error} />;
  if (!received || !saved) return <WorkspaceLoader />;
  const copy = async () => {
    setBusy(true);
    try { navigate(`/wizard-lite/p/${(await lite.create(written(saved, received))).id}`); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  /** A new design of the full wizard, with the study as it is on this screen. */
  const design = async () => {
    setBusy(true);
    try {
      const settings = toWizard(saved.study),
        made = await api<{ id: string; revision: number }>("/projects", json({ name: received.name }));
      await api(`/projects/${made.id}/tools/warehouse`, json({ revision: made.revision, settings }, "PUT"));
      navigate(`/workspaces/${made.id}/configurator`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <div className="wl-app wl-working">
      <header className="wl-bar">
        <Link to="/wizard-lite/received" className="wl-back"><ArrowLeft size={18} /><span>Received</span></Link>
        <span className="wl-project"><strong>{received.name}</strong><span>From {received.sender.name}, {day(received.sent_at)}. Changes here are not saved.</span></span>
        <div className="wl-bar-end">{error && <span role="alert">{error}</span>}<Button variant="ghost" disabled={busy} title="Creates a design in WH Wizard from this study" onClick={() => void design()}><Warehouse size={15} /><span>Open in WH Wizard</span></Button><Button className="wl-send" disabled={busy} onClick={() => void copy()}><Copy size={15} /><span>Copy to my projects</span></Button><AccountMenu /></div>
      </header>
      <Wizard saved={saved} titles={received} onChange={setSaved} />
    </div>
  );
}
