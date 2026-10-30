import { Link } from "react-router";
import AutomationConfigurator from "@/AutomationConfigurator";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
export default function ConfiguratorPage() {
  const { user } = useAuth(),
    { project, updateTool, busy } = useProject();
  return project ? (
    <AutomationConfigurator
      key={project.id}
      storageKey={`checkpoint.automation.v2:${user!.id}:${project.id}`}
      initialSettings={project.tool_settings.configurator}
      onSettingsChange={(v) => updateTool("configurator", v)}
    />
  ) : (
    <div className="main-content" role="status">
      {busy ? (
        "Loading workspace..."
      ) : (
        <>
          <h1>Choose a workspace</h1>
          <p>Open or create a workspace to use this tool.</p>
          <Link to="/workspaces" className="workspace-empty-link">
            Go to workspaces
          </Link>
        </>
      )}
    </div>
  );
}
