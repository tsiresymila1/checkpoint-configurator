import { Link, Navigate, useParams } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
import DataAnalysis from "@/features/analysis/data-analysis";
import WorkspaceLoader from "@/components/workspace-loader";
import FloatingToolChat from "@/features/chat/floating-tool-chat";
import { ToolInteractionProvider } from "@/features/chat/tool-interaction";

export default function AnalysisPage() {
  const { user } = useAuth(),
    { project, busy } = useProject(),
    { workspaceId } = useParams();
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
  const can = (tool: "pallet" | "configurator" | "analysis") =>
    user?.role === "admin" || user?.tools.includes(tool);
  // Only projects created from Zoho have Client Data: open the first tool the user has instead.
  if (!project.zoho_link)
    return (
      <Navigate
        to={
          can("pallet")
            ? `/workspaces/${project.id}/pallet-calculator`
            : can("configurator")
              ? `/workspaces/${project.id}/configurator`
              : "/workspaces"
        }
        replace
      />
    );
  if (!can("analysis"))
    return (
      <div className="main-content">
        <h1>Data & Operation Analysis</h1>
        <p>Data & Operation Analysis is not assigned to your account.</p>
      </div>
    );
  return (
    <ToolInteractionProvider key={project.id}>
      <DataAnalysis project={project} />
      <FloatingToolChat tool="analysis" title="Data & Operation Analysis" />
    </ToolInteractionProvider>
  );
}
