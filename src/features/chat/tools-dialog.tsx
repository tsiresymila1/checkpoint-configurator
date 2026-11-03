import { Link } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { RefreshCw, Plug, ChevronDown } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Connection } from "./types";
export default function ToolsDialog({
  open,
  onOpenChange,
  toolQuery,
  setToolQuery,
  toolsBusy,
  connections,
  onRefresh,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  toolQuery: string;
  setToolQuery: (v: string) => void;
  toolsBusy: boolean;
  connections: Connection[] | null;
  onRefresh: () => Promise<void>;
}) {
  const { user } = useAuth();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="chat-tools-modal">
        <DialogHeader>
          <DialogTitle>Connections & tools</DialogTitle>
          <DialogDescription>
            Tools use the server's shared MCP connection. Read-only calls run
            directly; other calls require confirmation.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {user?.role === "admin" && (
            <Button variant="outline" asChild>
              <Link to="/admin/connections" onClick={() => onOpenChange(false)}>
                Manage connections in Administration
              </Link>
            </Button>
          )}
          <details className="mcp-help">
            <summary>Adding servers and understanding confirmations</summary>
            <p>
              Administrators can add or disable servers in Administration /
              Connections. Zoho is included by default. Bearer tokens are
              encrypted on the server.
            </p>
            <p>
              Confirmation required means the tool may change data, or does not
              explicitly declare itself read-only. Ask in the chat, review the
              exact arguments, then approve or decline. This label does not mean
              the connection is broken.
            </p>
            <p>
              Reconnect required means an administrator must renew MCP
              authorization with Connect with OAuth in the server settings. Chat
              approval cannot replace OAuth authorization.
            </p>
          </details>
          <div className="chat-tools-search">
            <Input
              aria-label="Search MCP tools"
              placeholder="Search tools"
              value={toolQuery}
              onChange={(e) => setToolQuery(e.target.value)}
            />
            <Button
              className="mcp-manage-toggle"
              variant="outline"
              disabled={toolsBusy}
              onClick={() => void onRefresh()}
            >
              <RefreshCw size={15} /> Refresh
            </Button>
          </div>
          {toolsBusy && <p role="status">Discovering MCP tools…</p>}
          {connections?.map((connection) => (
            <section key={connection.id}>
              <h3>
                <Plug size={16} />
                {connection.label}
                <span>
                  {connection.connected
                    ? `${connection.count} tools available`
                    : "Reconnect required"}
                </span>
              </h3>
              {connection.error && <p role="alert">{connection.error}</p>}
              {connection.tools
                .filter((t) =>
                  (t.name + " " + t.description)
                    .toLowerCase()
                    .includes(toolQuery.toLowerCase()),
                )
                .map((tool) => (
                  <details key={tool.name}>
                    <summary>
                      {tool.name}
                      <span>
                        {tool.readOnly ? "Read only" : "Confirmation required"}
                        <ChevronDown size={13} />
                      </span>
                    </summary>
                    <p>{tool.description}</p>
                    <pre>{JSON.stringify(tool.inputSchema, null, 2)}</pre>
                  </details>
                ))}
            </section>
          ))}
          {connections?.length === 0 && (
            <p>
              No MCP connection is configured. Ask an administrator to connect
              Zoho.
            </p>
          )}
          <p className="chat-muted">
            Long conversations reuse a compact memory of older exchanges. Full
            history remains available; summaries can omit details. Provider
            prompt caching is used where supported, and actual cached tokens
            appear below each response.
          </p>
          <p className="chat-muted">
            Catalog cached for 10 minutes. Successful read results cached for up
            to 15 seconds per account; writes always run fresh and invalidate
            read caches. “Fresh Zoho data” bypasses the read cache.
          </p>
        </DialogBody>
        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}
