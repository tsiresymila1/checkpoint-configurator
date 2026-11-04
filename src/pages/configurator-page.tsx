import { useMemo } from "react";
import { skuCatalog } from "@/features/projects/sku-products";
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
  const catalog = useMemo(
    () => skuCatalog(project?.tool_settings.pallet),
    [project?.tool_settings.pallet],
  );
  if (!project && busy) return <WorkspaceLoader />;
  return project ? (
    <ToolInteractionProvider key={project.id}>
      <WarehouseStudy
        key={`${project.id}:${toolEpoch}`}
        name={project.name}
        initialSettings={project.tool_settings.warehouse}
        skuProducts={catalog.products}
        productDefaults={palletProductDefaults(
          catalog.products.find((p) => p.id === catalog.activeProductId)
            ?.settings,
        )}
        onChange={(v) => updateTool("warehouse", v)}
        canBudget={user?.role === "admin"}
        initialBudget={project.tool_settings.warehouse_budget}
        onBudgetChange={(v) => updateTool("warehouse_budget", v)}
      />
      <FloatingToolChat key={project.id} tool="warehouse" title="WH Wizard" />
    </ToolInteractionProvider>
  ) : (
    <div className="main-content">
      <h1>Choose a project</h1>
      <p>Open or create a project to use this tool.</p>
      <Link to="/workspaces" className="workspace-empty-link">
        Go to projects
      </Link>
    </div>
  );
}
