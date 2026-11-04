import { ToolInteractionProvider } from "@/features/chat/tool-interaction";
import { Link } from "react-router";
import WarehouseStudy from "@/WarehouseStudy";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
import { palletProductDefaults } from "@/features/projects/pallet-product";
import FloatingToolChat from "@/features/chat/floating-tool-chat";
import WorkspaceLoader from "@/components/workspace-loader";
export default function ConfiguratorPage() {
  const { user } = useAuth(),
    { project, updateTool, busy, toolEpoch } = useProject();
  if (!project && busy) return <WorkspaceLoader />;
  return project ? (
    <ToolInteractionProvider key={project.id}>
      <WarehouseStudy
        key={`${project.id}:${toolEpoch}`}
        name={project.name}
        initialSettings={project.tool_settings.warehouse}
        productDefaults={palletProductDefaults(project.tool_settings.pallet)}
        onChange={(v) => updateTool("warehouse", v)}
        canBudget={user?.role === "admin"}
        initialBudget={project.tool_settings.warehouse_budget}
        onBudgetChange={(v) => updateTool("warehouse_budget", v)}
      />
      <FloatingToolChat key={project.id} tool="warehouse" title="WH Wizard" />
    </ToolInteractionProvider>
  ) : (
    <div className="main-content">
      <h1>Choose a workspace</h1>
      <p>Open or create a workspace to use this tool.</p>
      <Link to="/workspaces" className="workspace-empty-link">
        Go to workspaces
      </Link>
    </div>
  );
}
