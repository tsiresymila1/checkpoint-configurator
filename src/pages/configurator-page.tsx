import { ToolInteractionProvider } from "@/features/chat/tool-interaction";
import { Link } from "react-router";
import AutomationConfigurator from "@/AutomationConfigurator";
import WarehouseStudy from "@/WarehouseStudy";
import { useState } from "react";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
import { palletProductDefaults } from "@/features/projects/pallet-product";
import FloatingToolChat from "@/features/chat/floating-tool-chat";
export default function ConfiguratorPage() {
  const [mode, setMode] = useState<"study" | "automation">("study");
  const { user } = useAuth(),
    { project, updateTool, busy, toolEpoch } = useProject();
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
          Automation concept
        </button>
      </div>
      {mode === "study" ? (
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
        title={mode === "study" ? "Warehouse study" : "Automation concept"}
      />
    </ToolInteractionProvider>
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
