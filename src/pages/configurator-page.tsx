import { useCallback, useEffect, useMemo, useState } from "react";
import AutomationConfigurator from "@/AutomationConfigurator";
import { skuCatalog } from "@/features/projects/sku-products";
import { ToolInteractionProvider } from "@/features/chat/tool-interaction";
import { Link, useLocation, useSearchParams } from "react-router";
import WarehouseStudy from "@/WarehouseStudy";
import { rackOf, warehouseBom } from "@/warehouse-link";
import type { Study } from "@/warehouse-study";
import { layout } from "@/warehouse-study";
import { configuratorSkus } from "@/features/system-configurator/skus";
import { systemConfiguratorCatalog } from "@/features/system-configurator/systems";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
import { palletProductDefaults } from "@/features/projects/pallet-product";
import FloatingToolChat from "@/features/chat/floating-tool-chat";
import WorkspaceLoader from "@/components/workspace-loader";
export default function ConfiguratorPage() {
  const [mode, setMode] = useState<"study" | "automation">("study");
  // Budget Hub deep links here with ?step=budget so the study opens on that step.
  // Without a step parameter the wizard starts at its first step.
  const [searchParams, setSearchParams] = useSearchParams();
  const { key } = useLocation();
  const stepParam = searchParams.get("step");
  const initialStep = stepParam ?? "building";
  useEffect(() => {
    if (stepParam) setMode("study");
  }, [stepParam, key]);
  // The System Configurator sends a configuration here once: the address does not keep asking for it.
  const useRack = searchParams.get("rack") ?? undefined;
  const rackUsed = useCallback(
    () => setSearchParams((now) => { const next = new URLSearchParams(now); next.delete("rack"); return next; }, { replace: true }),
    [setSearchParams],
  );
  const { user } = useAuth(),
    { project, updateTool, busy, toolEpoch } = useProject();
  const catalog = useMemo(
    () => skuCatalog(project?.tool_settings.pallet, project?.name),
    [project?.tool_settings.pallet, project?.name],
  );
  // The configurations designed in the System Configurator: a product of the study can be stored in one of them.
  const link = useMemo(() => {
    const skus = configuratorSkus(catalog.products);
    const saved = project?.tool_settings.system_configurator;
    const sources = saved ? systemConfiguratorCatalog(saved).configs.filter((c) => c.config) : [];
    return {
      racks: sources.map((c) => rackOf(c, skus)),
      bom: (study: Study) => warehouseBom(study, layout(study), sources, skus),
    };
  }, [catalog, project?.tool_settings.system_configurator]);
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
          link={link}
          design
          useRack={useRack}
          onRackUsed={rackUsed}
          requirements={project.requirements}
          canSend
          dealNumber={project.zoho_link?.deal?.number ?? ""}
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
      <h1>Choose a design</h1>
      <p>Open or create a design to use this tool.</p>
      <Link to="/workspaces" className="workspace-empty-link">
        Go to designs
      </Link>
    </div>
  );
}
