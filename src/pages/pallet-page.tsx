import { Link } from "react-router";
import PalletCalculator from "@/PalletCalculator";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
export default function PalletPage() {
  const { user } = useAuth(),
    { project, updateTool, busy } = useProject();
  return project ? (
    <PalletCalculator
      key={project.id}
      storageKey={`checkpoint.pallet.v4:${user!.id}:${project.id}`}
      initialSettings={project.tool_settings.pallet}
      onSettingsChange={(v) => updateTool("pallet", v)}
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
