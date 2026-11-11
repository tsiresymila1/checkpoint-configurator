import { useState } from "react";
import { Navigate } from "react-router";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import McpSettings from "@/features/chat/mcp-settings";
import ProviderSettings from "@/features/chat/provider-settings";
import WorkdriveSettings from "@/features/projects/workdrive-settings";

export default function ConnectionsPage() {
  const { user } = useAuth();
  const [modelsOpen, setModelsOpen] = useState(false);
  if (user?.role !== "admin") return <Navigate to="/workspaces" replace />;
  return (
    <div className="workspace-page connections-page">
      <div className="workspace-page-title">
        <div>
          <h1>Connections</h1>
          <p>Administration of model APIs and shared MCP servers.</p>
        </div>
      </div>
      <section className="profile-section">
        <div className="profile-section-heading">
          <h2>Model connections</h2>
          <p>
            Manage model APIs and Claude Code or Codex logins, their models and
            account access.
          </p>
        </div>
        <div>
          <Button onClick={() => setModelsOpen(true)}>Manage model connections</Button>
        </div>
      </section>
      <McpSettings onSaved={() => {}} />
      <WorkdriveSettings />
      <ProviderSettings
        open={modelsOpen}
        onOpenChange={setModelsOpen}
        onSaved={() => {}}
      />
    </div>
  );
}
