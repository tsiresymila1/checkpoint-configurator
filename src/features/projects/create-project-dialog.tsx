import { useEffect, useId, useState, useRef } from "react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import type { Project, ZohoReference, ZohoSelection } from "@/types";
import { useAuth } from "@/features/auth/auth-provider";
import { Link } from "react-router";
import { Loader2 } from "lucide-react";
type Capabilities = {
  ready: boolean;
  configured: boolean;
  missing: string[];
  error?: string;
};
type Page = { items: ZohoReference[]; page: number; has_more: boolean };
export default function CreateProjectDialog({
  open,
  onOpenChange,
  busy,
  create,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  busy: boolean;
  create: (name: string, zoho?: ZohoSelection) => Promise<Project>;
  onCreated: (p: Project) => void;
}) {
  const { user } = useAuth();
  const formId = useId();
  const [mode, setMode] = useState("local"),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const [cap, setCap] = useState<Capabilities | null>(null),
    [retry, setRetry] = useState(0),
    [portals, setPortals] = useState<ZohoReference[]>([]),
    [portal, setPortal] = useState(""),
    [projects, setProjects] = useState<ZohoReference[]>([]),
    [selected, setSelected] = useState(""),
    [page, setPage] = useState(1),
    [more, setMore] = useState(false),
    // What the user typed in the project search: it is looked up in Zoho, not only in the loaded list.
    [term, setTerm] = useState(""),
    [searching, setSearching] = useState(false);
  useEffect(() => {
    if (open) {
      setMode("local");
      setLoading(false);
      setName("");
      setError("");
      setSelected("");
      setPortal("");
      setCap(null);
      setProjects([]);
      setPage(1);
      setRetry(0);
      setTerm("");
      setSearching(false);
    }
  }, [open]);
  useEffect(() => {
    if (!open || mode !== "zoho") return;
    let live = true;
    setLoading(true);
    setError("");
    void api<Capabilities>(
      "/projects/sources/zoho/capabilities" + (retry ? "?fresh=true" : ""),
    )
      .then(async (c) => {
        if (!live) return;
        setCap(c);
        if (c.ready) {
          const p = await api<Page>("/projects/sources/zoho/portals");
          if (live) {
            setPortals(p.items);
            setPortal((v) =>
              p.items.some((p) => p.id === v) ? v : (p.items[0]?.id ?? ""),
            );
          }
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [open, mode, retry]);
  useEffect(() => {
    if (!open || mode !== "zoho" || !cap?.ready || !portal) return;
    let live = true;
    setPage(1);
    setMore(false);
    setLoading(true);
    setError("");
    void api<Page>(
      `/projects/sources/zoho/projects?portal_id=${encodeURIComponent(portal)}&page=1&search=${encodeURIComponent(term)}`,
    )
      .then((p) => {
        if (live) {
          setProjects(p.items);
          setMore(p.has_more);
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) {
          setLoading(false);
          setSearching(false);
        }
      });
    return () => {
      live = false;
    };
  }, [open, mode, portal, cap, term]);
  useEffect(() => {
    setSelected("");
    setTerm("");
    setSearching(false);
  }, [portal]);
  const requestScope = useRef("");
  requestScope.current = `${open}:${mode}:${portal}:${term}`;
  async function loadMore() {
    const scope = requestScope.current;
    setLoading(true);
    setError("");
    try {
      const p = await api<Page>(
        `/projects/sources/zoho/projects?portal_id=${encodeURIComponent(portal)}&page=${page + 1}&search=${encodeURIComponent(term)}`,
      );
      if (scope !== requestScope.current) return;
      setProjects((v) => [
        ...v,
        ...p.items.filter(
          (item) => !v.some((existing) => existing.id === item.id),
        ),
      ]);
      setPage(p.page);
      setMore(p.has_more);
    } catch (e) {
      if (scope === requestScope.current) setError((e as Error).message);
    } finally {
      if (scope === requestScope.current) setLoading(false);
    }
  }
  const loadingMessage = searching
    ? "Searching Zoho projects..."
    : !cap
    ? "Connecting to Zoho..."
    : !portals.length
      ? "Loading Zoho portals..."
      : !projects.length
        ? "Loading Zoho projects..."
        : "Loading more projects...";
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!busy) onOpenChange(v);
      }}
    >
      <DialogContent className="modal create-project-dialog">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            Create an independent project or link an existing Zoho Projects
            project.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <form
            id={formId}
            className="project-create-fields"
            onSubmit={async (e) => {
              e.preventDefault();
              setError("");
              try {
                const p = await create(
                  name.trim(),
                  mode === "zoho"
                    ? { portal_id: portal, project_id: selected }
                    : undefined,
                );
                onOpenChange(false);
                onCreated(p);
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <fieldset disabled={busy}>
              <legend>Project source</legend>
              <label>
                <input
                  type="radio"
                  name={formId + "-source"}
                  checked={mode === "local"}
                  onChange={() => {
                    setMode("local");
                    setLoading(false);
                    setError("");
                  }}
                />{" "}
                Independent project
              </label>
              <label>
                <input
                  type="radio"
                  name={formId + "-source"}
                  checked={mode === "zoho"}
                  onChange={() => {
                    setMode("zoho");
                    setName("");
                    setError("");
                    setLoading(true);
                  }}
                />{" "}
                From Zoho Projects
              </label>
            </fieldset>
            {mode === "local" ? (
              <p className="form-note">
                This project will have no Zoho association.
              </p>
            ) : (
              <>
                {loading && (
                  <div
                    className="zoho-loading"
                    role="status"
                    aria-live="polite"
                  >
                    <Loader2 size={16} className="spin" aria-hidden="true" />
                    <span>{loadingMessage}</span>
                  </div>
                )}
                {cap && !cap.ready && (
                  <div className="project-source-notice" role="status">
                    <strong>Zoho integration is not ready</strong>
                    <p>
                      {cap.error ??
                        (cap.missing.length
                          ? "Enable these read-only tools in Zoho MCP: " +
                            cap.missing.join(", ") +
                            "."
                          : "Ask an administrator to configure the Zoho MCP connection.")}
                    </p>
                    {user?.role === "admin" && (
                      <Link to="/admin/connections">Manage connections</Link>
                    )}
                  </div>
                )}
                {cap?.ready && (
                  <>
                    <label>
                      Zoho portal
                      <Select
                        aria-label="Zoho portal"
                        value={portal}
                        disabled={loading || busy}
                        placeholder={
                          loading ? "Loading portals..." : "Choose a portal"
                        }
                        options={portals.map((p) => ({
                          value: p.id,
                          label: p.name,
                        }))}
                        onValueChange={(id) => {
                          setPortal(id);
                          setSelected("");
                          setName("");
                          setProjects([]);
                          setMore(false);
                        }}
                      />
                    </label>
                    <label>
                      Zoho project
                      <Combobox
                        aria-label="Zoho project"
                        value={selected}
                        disabled={(loading && !searching) || busy}
                        placeholder={
                          loading && !projects.length
                            ? "Loading projects..."
                            : "Choose a project"
                        }
                        searchPlaceholder="Search all Zoho projects"
                        searching={loading}
                        onSearch={(q) => {
                          if (q === term) return;
                          setSearching(true);
                          setTerm(q);
                        }}
                        emptyText="No project matches"
                        options={projects.map((p) => ({
                          value: p.id,
                          label: p.name,
                        }))}
                        footer={
                          more && (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={loading || busy}
                              onClick={() => void loadMore()}
                            >
                              Load more projects
                            </Button>
                          )
                        }
                        onValueChange={(id) => {
                          setSelected(id);
                          setName(
                            projects
                              .find((p) => p.id === id)
                              ?.name.slice(0, 120) ?? "",
                          );
                        }}
                      />
                    </label>
                    {!loading && !projects.length && !term && (
                      <p>No projects were returned for this portal.</p>
                    )}
                    <p className="form-note">
                      Available CRM deal IDs and WorkDrive folders will be
                      linked. File access depends on the read-only tools enabled
                      in Zoho MCP.
                    </p>
                  </>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  disabled={loading || busy}
                  onClick={() => setRetry((v) => v + 1)}
                >
                  Refresh Zoho connection
                </Button>
              </>
            )}
            {(mode === "local" || selected) && (
              <label>
                Project name
                <Input
                  aria-label="Project name"
                  autoFocus={mode === "local"}
                  required
                  maxLength={120}
                  value={name}
                  disabled={busy}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
          </form>
        </DialogBody>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            form={formId}
            disabled={
              busy ||
              loading ||
              !name.trim() ||
              (mode === "zoho" && (!cap?.ready || !selected))
            }
          >
            {busy ? "Creating..." : "Create project"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
