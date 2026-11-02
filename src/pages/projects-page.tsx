import { DropdownMenu } from "radix-ui";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import ConfirmDialog from "@/components/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { Project } from "@/types";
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
import { Select } from "@/components/ui/select";
import { useProject } from "@/features/projects/project-provider";
import { useAuth } from "@/features/auth/auth-provider";
export default function ProjectsPage() {
  const {
      projects,
      select,
      create,
      busy,
      refreshList,
      renameWorkspace,
      deleteWorkspace,
    } = useProject(),
    { user } = useAuth(),
    navigate = useNavigate();
  const [query, setQuery] = useState(""),
    [name, setName] = useState(""),
    [adding, setAdding] = useState(false),
    [error, setError] = useState(""),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(10);
  const [renaming, setRenaming] = useState<Project | null>(null),
    [deleting, setDeleting] = useState<Project | null>(null),
    [newName, setNewName] = useState(""),
    [actionError, setActionError] = useState("");
  useEffect(() => {
    void refreshList().catch((e) => setError(e.message));
  }, []);
  const filtered = projects.filter((p) =>
    p.name.toLowerCase().includes(query.toLowerCase()),
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize)),
    currentPage = Math.min(page, pageCount),
    start = (currentPage - 1) * pageSize;
  const visible = filtered.slice(start, start + pageSize);
  useEffect(() => setPage((p) => Math.min(p, pageCount)), [pageCount]);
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
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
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
        {visible.map((p) => (
          <div className="workspace-row" key={p.id}>
            <button
              className="workspace-open"
              disabled={busy}
              onClick={() => void open(p.id)}
              aria-label={`Open ${p.name}`}
            >
              <span className="workspace-name">
                <FolderOpen size={20} />
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {p.owner_id === user!.id ? "Owner" : "Editor"}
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
            </button>
            {p.owner_id === user!.id ? (
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="workspace-actions-trigger"
                    disabled={busy}
                    aria-label={`Actions for ${p.name}`}
                  >
                    <MoreHorizontal size={17} />
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    className="row-menu"
                    align="end"
                    sideOffset={5}
                  >
                    <DropdownMenu.Item
                      onSelect={() => {
                        setActionError("");
                        setNewName(p.name);
                        setRenaming(p);
                      }}
                    >
                      <Pencil size={15} />
                      Rename
                    </DropdownMenu.Item>
                    <DropdownMenu.Item
                      className="destructive"
                      onSelect={() => {
                        setActionError("");
                        setDeleting(p);
                      }}
                    >
                      <Trash2 size={15} />
                      Delete workspace
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            ) : (
              <ArrowUpRight size={16} />
            )}
          </div>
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
                : "Create a workspace to keep your warehouse and pallet settings together."}
            </p>
            {!query && (
              <Button onClick={() => setAdding(true)}>Create workspace</Button>
            )}
          </div>
        )}
      </div>
      {filtered.length > 0 && (
        <nav className="workspace-pagination" aria-label="Workspace pagination">
          <span aria-live="polite">
            {start + 1}–{Math.min(start + pageSize, filtered.length)} of{" "}
            {filtered.length}
          </span>
          <div className="workspace-page-size">
            <span>Per page</span>
            <Select
              aria-label="Workspaces per page"
              value={String(pageSize)}
              onValueChange={(value) => {
                setPageSize(Number(value));
                setPage(1);
              }}
              options={[10, 25, 50].map((n) => ({
                value: String(n),
                label: String(n),
              }))}
            />
          </div>
          <div className="workspace-page-controls">
            <Button
              variant="outline"
              disabled={busy || currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
            >
              Previous
            </Button>
            <span aria-live="polite">
              Page {currentPage} of {pageCount}
            </span>
            <Button
              variant="outline"
              disabled={busy || currentPage === pageCount}
              onClick={() => setPage(currentPage + 1)}
            >
              Next
            </Button>
          </div>
        </nav>
      )}
      <Dialog
        open={!!renaming}
        onOpenChange={(value) => {
          if (!value && !busy) setRenaming(null);
        }}
      >
        <DialogContent className="workspace-rename-dialog">
          <DialogTitle>Rename workspace</DialogTitle>
          <DialogDescription>
            Update the name for everyone in this workspace.
          </DialogDescription>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!renaming) return;
              setActionError("");
              try {
                await renameWorkspace(renaming.id, newName.trim());
                setRenaming(null);
              } catch (e) {
                setActionError((e as Error).message);
              }
            }}
          >
            <label>
              Workspace name
              <Input
                autoFocus
                required
                maxLength={120}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>
            {actionError && (
              <p className="form-error" role="alert">
                {actionError}
              </p>
            )}
            <div className="confirm-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setRenaming(null)}
              >
                Cancel
              </Button>
              <Button disabled={busy || !newName.trim()}>Save name</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(value) => {
          if (!value) setDeleting(null);
        }}
        title="Delete workspace?"
        description={`Deleting "${deleting?.name ?? ""}" permanently removes its saved settings, files and shared access.`}
        confirmLabel="Delete workspace"
        destructive
        busy={busy}
        error={actionError}
        onConfirm={() => {
          if (!deleting) return;
          setActionError("");
          void deleteWorkspace(deleting.id)
            .then(() => setDeleting(null))
            .catch((e) => setActionError(e.message));
        }}
      />
    </div>
  );
}
