import AutomationConfigurator from "@/AutomationConfigurator";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
export default function ConfiguratorPage() {
  const { user } = useAuth(),
    { project, updateTool } = useProject();
  return project ? (
    <AutomationConfigurator
      key={project.id}
      storageKey={`checkpoint.automation.v2:${user!.id}:${project.id}`}
      initialSettings={project.tool_settings.configurator}
      onSettingsChange={(v) => updateTool("configurator", v)}
    />
  ) : (
    <div className="main-content" role="status">
      Loading workspace...
    </div>
  );
}
