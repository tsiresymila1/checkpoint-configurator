import { lazy, Suspense, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
import type { ToolChatScope } from "@/pages/chat-page";
import "./floating-tool-chat.css";
import { useToolInteraction } from "./tool-interaction";
import WorkspaceLoader from "@/components/workspace-loader";

const ChatPage = lazy(() => import("@/pages/chat-page"));
export default function FloatingToolChat({
  tool,
  title,
}: {
  tool: ToolChatScope["workspace_tool"];
  title: string;
}) {
  const { user } = useAuth();
  const { project, flush, refreshActiveTool } = useProject();
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const interact = useToolInteraction();
  if (!project || !(user?.role === "admin" || user?.tools.includes("chat")))
    return null;
  return (
    <>
      {started && (
        <aside
          className="tool-chat-panel"
          aria-label={`${title} assistant`}
          hidden={!open}
        >
          <header>
            <div>
              <strong>{title} assistant</strong>
              <small>{project.name} · Tool actions and Zoho</small>
            </div>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Minimize tool chat"
              onClick={() => setOpen(false)}
            >
              <X size={17} />
            </Button>
          </header>
          <Suspense
            fallback={
              <WorkspaceLoader fullScreen={false} label="Opening chat…" />
            }
          >
            <ChatPage
              key={`${project.id}:${tool}`}
              scope={{ workspace_id: project.id, workspace_tool: tool }}
              beforeSend={flush}
              onToolApplied={refreshActiveTool}
              onUiAction={interact}
            />
          </Suspense>
        </aside>
      )}
      {!open && (
        <button
          type="button"
          className="tool-chat-fab"
          aria-label="Open tool assistant"
          title="Ask the assistant"
          onClick={() => {
            setStarted(true);
            setOpen(true);
          }}
        >
          <Sparkles size={22} aria-hidden="true" />
        </button>
      )}
    </>
  );
}
