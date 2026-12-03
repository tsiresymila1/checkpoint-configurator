import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import ProjectPickerDialog from "@/components/project-picker-dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
import DataAnalysis from "@/features/analysis/data-analysis";
import WorkspaceLoader from "@/components/workspace-loader";
import FloatingToolChat from "@/features/chat/floating-tool-chat";
import { ToolInteractionProvider } from "@/features/chat/tool-interaction";

export default function AnalysisPage() {
  const { user } = useAuth(),
    { project, busy } = useProject(),
    { workspaceId } = useParams(),
    navigate = useNavigate(),
    [picking, setPicking] = useState(false);
  if (!project && busy) return <WorkspaceLoader />;
  // The project of the address is being opened: the one open until now is not this page's project, and
  // must not decide where to go (it may not be made from Zoho).
  if (project && workspaceId && project.id !== workspaceId) return <WorkspaceLoader />;
  if (!project)
    return (
      <div className="main-content">
        <h1>Choose a project</h1>
        <p>Open or create a project to use this tool.</p>
        <Link to="/workspaces" className="workspace-empty-link">
          Go to projects
        </Link>
      </div>
    );
  if (user?.role !== "admin" && !user?.tools.includes("analysis"))
    return (
      <div className="main-content">
        <h1>Data & Operation Analysis</h1>
        <p>Data & Operation Analysis is not assigned to your account.</p>
      </div>
    );
  // Only projects created from Zoho have Client Data: say so and offer one that has it.
  if (!project.zoho_link)
    return (
      <div className="main-content">
        <h1>Data & Operation Analysis</h1>
        <p>
          “{project.name}” was not made from Zoho, so it has no Client Data to
          analyze.
        </p>
        <Button onClick={() => setPicking(true)}>Choose a Zoho project</Button>
        <ProjectPickerDialog
          open={picking}
          tool="Data & Operation Analysis"
          zohoOnly
          onOpenChange={setPicking}
          onPick={(id) => navigate(`/workspaces/${id}/data-analysis`)}
        />
      </div>
    );
  return (
    <ToolInteractionProvider key={project.id}>
      <DataAnalysis project={project} />
      <FloatingToolChat tool="analysis" title="Data & Operation Analysis" />
    </ToolInteractionProvider>
  );
}
