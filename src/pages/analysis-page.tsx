import { Link } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
import DataAnalysis from "@/features/analysis/data-analysis";
import WorkspaceLoader from "@/components/workspace-loader";

export default function AnalysisPage() {
  const { user } = useAuth(),
    { project, busy } = useProject();
  if (!project && busy) return <WorkspaceLoader />;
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
  const allowed = user?.role === "admin" || user?.tools.includes("analysis");
  if (!project.zoho_link || !allowed)
    return (
      <div className="main-content">
        <h1>Data & Operation Analysis</h1>
        <p>
          {!project.zoho_link
            ? "Data & Operation Analysis is available for projects created from Zoho Projects."
            : "Data & Operation Analysis is not assigned to your account."}
        </p>
      </div>
    );
  return <DataAnalysis key={project.id} project={project} />;
}
