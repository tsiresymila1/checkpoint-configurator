import PalletCalculator from "@/PalletCalculator";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
export default function PalletPage() {
  const { user } = useAuth(),
    { project, updateTool } = useProject();
  return project ? (
    <PalletCalculator
      key={project.id}
      storageKey={`checkpoint.pallet.v4:${user!.id}:${project.id}`}
      initialSettings={project.tool_settings.pallet}
      onSettingsChange={(v) => updateTool("pallet", v)}
    />
  ) : (
    <div className="main-content" role="status">
      Loading workspace...
    </div>
  );
}
