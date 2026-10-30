import AutomationConfigurator from "@/AutomationConfigurator";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
export default function ConfiguratorPage() {
  const { user } = useAuth(),
    { project } = useProject();
  return project ? (
    <AutomationConfigurator
      key={project.id}
      storageKey={`checkpoint.automation.v2:${user!.id}:${project.id}`}
    />
  ) : (
    <div className="main-content">
      <p>Loading project…</p>
    </div>
  );
}
