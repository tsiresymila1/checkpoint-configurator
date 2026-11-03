import WorkspaceRow from "@/features/projects/workspace-row";
import { api, json } from "@/api";
import { Pagination, useTablePage } from "@/features/tables/pagination";
import SelectionCheckbox from "@/features/tables/selection-checkbox";
import BulkActions from "@/features/tables/bulk-actions";
import ConfirmDialog from "@/components/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import type { Project } from "@/types";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
    [error, setError] = useState("");
  const [selected, setSelected] = useState<string[]>([]),
    [bulkBusy, setBulkBusy] = useState(false);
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
  const pagination = useTablePage(filtered, query),
    { visible } = pagination;
  const eligible = visible.filter((p) => p.owner_id === user!.id);
  const chosen = projects.filter(
    (p) => selected.includes(p.id) && p.owner_id === user!.id,
  );
  const toggle = (id: string, value: boolean) =>
    setSelected((ids) =>
      value ? [...new Set([...ids, id])] : ids.filter((v) => v !== id),
    );
  async function bulk(action: (id: string) => Promise<unknown>) {
    setBulkBusy(true);
    const failures: string[] = [];
    try {
      for (const p of chosen) {
        try {
          await action(p.id);
          setSelected((ids) => ids.filter((id) => id !== p.id));
        } catch (e) {
          failures.push(`${p.name}: ${(e as Error).message}`);
        }
      }
      await refreshList();
      if (failures.length) throw new Error(failures.join("; "));
    } finally {
      setBulkBusy(false);
    }
  }
  async function open(id: string) {
    try {
      await select(id);
      const tool =
        user?.role === "admin" || user?.tools.includes("configurator")
          ? "configurator"
          : "pallet-calculator";
      navigate(`/workspaces/${id}/${tool}`);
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
              pagination.setPage(1);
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
      <BulkActions
        count={chosen.length}
        names={chosen.map((p) => p.name)}
        busy={bulkBusy || busy}
        onClear={() => setSelected([])}
        description="This permanently removes their settings, files and shared access."
        onDelete={() => bulk(deleteWorkspace)}
        onShare={(email) =>
          bulk((id) => api(`/projects/${id}/members`, json({ email })))
        }
      />
      <div className="workspace-list selectable-list">
        <div className="workspace-list-head">
          <SelectionCheckbox
            label="Select workspaces on this page"
            checked={
              eligible.length > 0 &&
              eligible.every((p) => selected.includes(p.id))
            }
            partial={
              eligible.some((p) => selected.includes(p.id)) &&
              !eligible.every((p) => selected.includes(p.id))
            }
            disabled={bulkBusy || busy}
            onChange={(v) =>
              setSelected((ids) =>
                v
                  ? [...new Set([...ids, ...eligible.map((p) => p.id)])]
                  : ids.filter((id) => !eligible.some((p) => p.id === id)),
              )
            }
          />
          <span>Workspace</span>
          <span>Tools saved</span>
          <span>Access</span>
          <span />
        </div>
        {visible.map((p) => (
          <WorkspaceRow
            key={p.id}
            p={p}
            userId={user!.id}
            selected={selected.includes(p.id)}
            busy={busy || bulkBusy}
            onSelect={(v) => toggle(p.id, v)}
            onOpen={() => void open(p.id)}
            onRename={() => {
              setActionError("");
              setNewName(p.name);
              setRenaming(p);
            }}
            onDelete={() => {
              setActionError("");
              setDeleting(p);
            }}
          />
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
      <Pagination
        total={filtered.length}
        label="Workspaces"
        busy={busy || bulkBusy}
        {...pagination}
      />
      <Dialog
        open={!!renaming}
        onOpenChange={(value) => {
          if (!value && !busy) setRenaming(null);
        }}
      >
        <DialogContent className="workspace-rename-dialog">
          <DialogHeader>
            <DialogTitle>Rename workspace</DialogTitle>
            <DialogDescription>
              Update the name for everyone in this workspace.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <form
              id="dialog-form-projects-page-0"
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
            </form>
          </DialogBody>
          <DialogFooter>
            <div className="confirm-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setRenaming(null)}
              >
                Cancel
              </Button>
              <Button
                form="dialog-form-projects-page-0"
                disabled={busy || !newName.trim()}
              >
                Save name
              </Button>
            </div>
          </DialogFooter>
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
