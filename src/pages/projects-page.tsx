import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
  ArrowUpRight,
  Plus,
  Search,
  Users,
  Warehouse,
  Boxes,
  FolderOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useProject } from "@/features/projects/project-provider";
import { useAuth } from "@/features/auth/auth-provider";
export default function ProjectsPage() {
  const { projects, select, create, busy, refreshList } = useProject(),
    { user } = useAuth(),
    navigate = useNavigate();
  const [query, setQuery] = useState(""),
    [name, setName] = useState(""),
    [adding, setAdding] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    void refreshList().catch((e) => setError(e.message));
  }, []);
  const filtered = projects.filter((p) =>
    p.name.toLowerCase().includes(query.toLowerCase()),
  );
  async function open(id: string) {
    try {
      await select(id);
      navigate("/configurator");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="workspace-page">
      <div className="workspace-page-title">
        <div>
          <h1>Workspaces</h1>
          <p>
            Warehouse concepts, pallet plans and the people working on them.
          </p>
        </div>
        <Button onClick={() => setAdding(true)}>
          <Plus size={16} />
          New workspace
        </Button>
      </div>
      <div className="workspace-list-toolbar">
        <div className="workspace-search">
          <Search size={17} />
          <Input
            aria-label="Search workspaces"
            placeholder="Search workspaces..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <span>
          {projects.length} workspace{projects.length === 1 ? "" : "s"}
        </span>
      </div>
      {adding && (
        <form
          className="workspace-create"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await create(name.trim());
              setAdding(false);
              setName("");
              navigate("/configurator");
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <Input
            autoFocus
            aria-label="Workspace name"
            placeholder="Workspace name"
            value={name}
            required
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
          />
          <Button disabled={busy || !name.trim()}>Create workspace</Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setAdding(false)}
          >
            Cancel
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}
      <div className="workspace-list">
        <div className="workspace-list-head">
          <span>Workspace</span>
          <span>Tools saved</span>
          <span>Access</span>
          <span />
        </div>
        {filtered.map((p) => (
          <button
            className="workspace-row"
            key={p.id}
            disabled={busy}
            onClick={() => void open(p.id)}
          >
            <span className="workspace-name">
              <FolderOpen size={20} />
              <span>
                <strong>{p.name}</strong>
                <small>
                  {p.documents.length} document
                  {p.documents.length === 1 ? "" : "s"}
                  <span className="workspace-mobile-access">
                    {p.owner_id !== user!.id
                      ? " - Shared with you"
                      : p.members.length
                        ? ` - ${p.members.length + 1} members`
                        : " - Only you"}
                  </span>
                </small>
              </span>
            </span>
            <span className="workspace-tools">
              {p.tool_settings.configurator && (
                <span>
                  <Warehouse size={15} />
                  Warehouse
                </span>
              )}
              {p.tool_settings.pallet && (
                <span>
                  <Boxes size={15} />
                  Pallet
                </span>
              )}
              {!Object.keys(p.tool_settings).length && (
                <span>No saved parameters</span>
              )}
            </span>
            <span className="workspace-access">
              <Users size={15} />
              {p.owner_id === user!.id
                ? p.members.length
                  ? `${p.members.length + 1} members`
                  : "Only you"
                : "Shared with you"}
            </span>
            <ArrowUpRight size={18} />
          </button>
        ))}
        {!filtered.length && (
          <div className="workspace-empty">
            <h2>
              {query
                ? "No matching workspaces"
                : "Your next warehouse starts here"}
            </h2>
            <p>
              {query
                ? "Try another workspace name."
                : "Create a workspace to keep your layouts, pallet settings and documents together."}
            </p>
            {!query && (
              <Button onClick={() => setAdding(true)}>Create workspace</Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
