import { useEffect, useMemo, useState } from "react";
import AutomationConfigurator from "@/AutomationConfigurator";
import { skuCatalog } from "@/features/projects/sku-products";
import { ToolInteractionProvider } from "@/features/chat/tool-interaction";
import { Link, useLocation, useSearchParams } from "react-router";
import WarehouseStudy from "@/WarehouseStudy";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
import { palletProductDefaults } from "@/features/projects/pallet-product";
import FloatingToolChat from "@/features/chat/floating-tool-chat";
import WorkspaceLoader from "@/components/workspace-loader";
export default function ConfiguratorPage() {
  const [mode, setMode] = useState<"study" | "automation">("study");
  // Budget Hub deep links here with ?step=budget so the study opens on that step.
  // Without a step parameter the wizard starts at its first step.
  const [searchParams] = useSearchParams();
  const { key } = useLocation();
  const stepParam = searchParams.get("step");
  const initialStep = stepParam ?? "building";
  useEffect(() => {
    if (stepParam) setMode("study");
  }, [stepParam, key]);
  const { user } = useAuth(),
    { project, updateTool, busy, toolEpoch } = useProject();
  const catalog = useMemo(
    () => skuCatalog(project?.tool_settings.pallet, project?.name),
    [project?.tool_settings.pallet, project?.name],
  );
  if (!project && busy) return <WorkspaceLoader />;
  return project ? (
    <ToolInteractionProvider key={`${project.id}:${mode}`}>
      <div className="study-mode-switch">
        <button
          aria-pressed={mode === "study"}
          onClick={() => setMode("study")}
        >
          Warehouse study
        </button>
        <button
          aria-pressed={mode === "automation"}
          onClick={() => setMode("automation")}
        >
          ASRS Simulator
        </button>
      </div>
      {mode === "study" ? (
        <WarehouseStudy
          key={`${project.id}:${toolEpoch}`}
          initialStep={initialStep}
          name={project.name}
          planKey={`checkpoint.warehouse-plan:${user!.id}:${project.id}`}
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
      ) : (
        <AutomationConfigurator
          key={`${project.id}:${toolEpoch}`}
          storageKey={`checkpoint.automation.v2:${user!.id}:${project.id}`}
          initialSettings={project.tool_settings.configurator}
          onSettingsChange={(v) => updateTool("configurator", v)}
        />
      )}
      <FloatingToolChat
        key={`${project.id}:${mode}`}
        tool={mode === "study" ? "warehouse" : "configurator"}
        title={mode === "study" ? "WH Wizard" : "ASRS Simulator"}
      />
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
