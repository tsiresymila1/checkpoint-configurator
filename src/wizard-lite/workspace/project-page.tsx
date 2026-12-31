import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import WorkspaceLoader from "@/components/workspace-loader";
import { Button } from "@/components/ui/button";
import { UNDERLAY_KEY } from "@/warehouse-underlay";
import { lite, type Project } from "../api";
import { readSaved } from "../domain/saved";
import type { Saved } from "../domain/types";
import Wizard from "../wizard";
import ProjectBar from "./project-bar";
import { useAutosave } from "./use-autosave";

type Open = { project: Project; saved: Saved };

/** One project, over the whole window. */
export default function ProjectPage() {
  const { projectId = "" } = useParams(),
    [open, setOpen] = useState<Open>(),
    [error, setError] = useState("");
  useEffect(() => {
    let here = true;
    setOpen(undefined);
    // The plan traced for another project does not follow into this one.
    try { localStorage.removeItem(UNDERLAY_KEY); } catch { /* Nothing was kept. */ }
    lite.read(projectId).then((project) => {
      const saved = readSaved(project.state);
      if (!here) return;
      if (saved) setOpen({ project, saved: { ...saved, name: project.name } });
      else setError("This project cannot be read.");
    }, (e: Error) => here && setError(e.message));
    return () => { here = false; };
  }, [projectId]);
  if (error) return <Missing text={error} />;
  return open ? <Workspace key={open.project.id} {...open} /> : <WorkspaceLoader />;
}

function Workspace({ project, saved }: Open) {
  const kept = useAutosave(project, saved), [tour, setTour] = useState(0);
  return (
    <div className="wl-app wl-working">
      <ProjectBar project={project} kept={kept} onTour={() => setTour((n) => n + 1)} />
      <Wizard saved={kept.saved} titles={kept.titles} onChange={kept.change} tour={tour} />
    </div>
  );
}

export const Missing = ({ text }: { text: string }) => (
  <div className="status-page" role="alert"><h1>Project unavailable</h1><p>{text}</p><Button asChild><Link to="/wizard-lite">Back to my projects</Link></Button></div>
);
