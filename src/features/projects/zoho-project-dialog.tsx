import { useEffect, useState, useRef } from "react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import { Link2 } from "lucide-react";
import { useAuth } from "@/features/auth/auth-provider";
import type { Project, ZohoLink, ZohoReference } from "@/types";
import { ClientDataSection, DealSummary } from "./client-data";
function References({ items }: { items: ZohoReference[] }) {
  return (
    <ul className="zoho-references">
      {items.map((item) => (
        <li key={item.id}>
          <div>
            {item.url ? (
              <a href={item.url} target="_blank" rel="noopener noreferrer">
                {item.name}
              </a>
            ) : (
              <strong>{item.name}</strong>
            )}
            <code>{item.id}</code>
          </div>
          {item.is_folder && <small>Folder</small>}
        </li>
      ))}
    </ul>
  );
}
export function ZohoProjectDialog({
  project,
  onClose,
}: {
  project: Project | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const canRead = user?.role === "admin" || user?.tools.includes("chat");
  const canAnalyze = user?.role === "admin" || user?.tools.includes("analysis");
  const [link, setLink] = useState<ZohoLink | null>(project?.zoho_link ?? null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [folder, setFolder] = useState(""),
    [files, setFiles] = useState<ZohoReference[]>([]),
    [page, setPage] = useState(1),
    [more, setMore] = useState(false),
    [fileError, setFileError] = useState(""),
    [loadingFiles, setLoadingFiles] = useState(false);
  useEffect(() => {
    if (!project) return;
    let live = true;
    setBusy(true);
    setError("");
    void api<ZohoLink | null>(`/projects/${project.id}/zoho`)
      .then((v) => {
        if (live) {
          setLink(v);
          setFolder(v?.workdrive_folders[0]?.id ?? "");
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [project?.id]);
  useEffect(() => {
    if (!project || !folder || !canRead) return;
    let live = true;
    setFiles([]);
    setPage(1);
    setMore(false);
    setFileError("");
    setLoadingFiles(true);
    void api<{ items: ZohoReference[]; has_more: boolean }>(
      `/projects/${project.id}/zoho/files?folder_id=${encodeURIComponent(folder)}&page=1&fresh=${link?.fetched_at !== project.zoho_link?.fetched_at}`,
    )
      .then((v) => {
        if (live) {
          setFiles(v.items);
          setMore(v.has_more);
        }
      })
      .catch((e) => {
        if (live) setFileError(e.message);
      })
      .finally(() => {
        if (live) setLoadingFiles(false);
      });
    return () => {
      live = false;
    };
  }, [project?.id, folder, canRead, link?.fetched_at]);
  async function refresh() {
    if (!project) return;
    setBusy(true);
    setError("");
    try {
      const v = await api<ZohoLink>(
        `/projects/${project.id}/zoho/refresh`,
        json({}),
      );
      setLink(v);
      setFolder(v.workdrive_folders[0]?.id ?? "");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const requestScope = useRef("");
  requestScope.current = `${project?.id}:${folder}`;
  async function loadMore() {
    if (!project) return;
    const scope = requestScope.current;
    setLoadingFiles(true);
    setFileError("");
    try {
      const v = await api<{ items: ZohoReference[]; has_more: boolean }>(
        `/projects/${project.id}/zoho/files?folder_id=${encodeURIComponent(folder)}&page=${page + 1}&fresh=${link?.fetched_at !== project.zoho_link?.fetched_at}`,
      );
      if (scope !== requestScope.current) return;
      setFiles((items) => [
        ...items,
        ...v.items.filter((item) => !items.some((old) => old.id === item.id)),
      ]);
      setMore(v.has_more);
      setPage((v) => v + 1);
    } catch (e) {
      if (scope === requestScope.current) setFileError((e as Error).message);
    } finally {
      if (scope === requestScope.current) setLoadingFiles(false);
    }
  }
  return (
    <Dialog
      open={!!project}
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent className="modal zoho-project-dialog">
        <DialogHeader>
          <DialogTitle>Zoho data</DialogTitle>
          <DialogDescription>
            {project?.name} - saved references and linked files.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {busy && <p role="status">Loading project data...</p>}
          {link && (
            <>
              <section>
                <h3>{link.project_id ? "Zoho Projects" : "Zoho CRM"}</h3>
                {link.url ? (
                  <a href={link.url} target="_blank" rel="noopener noreferrer">
                    {link.name}
                  </a>
                ) : (
                  <strong>{link.name}</strong>
                )}
                <dl className="zoho-identifiers">
                  {link.project_id ? (
                    <>
                      <dt>Portal ID</dt>
                      <dd>{link.portal_id}</dd>
                      <dt>Project ID</dt>
                      <dd>{link.project_id}</dd>
                    </>
                  ) : (
                    <>
                      <dt>Deal ID</dt>
                      <dd>{link.deal_id}</dd>
                    </>
                  )}
                </dl>
                <p className="form-note">
                  Updated {new Date(link.fetched_at * 1000).toLocaleString()}
                </p>
              </section>
              <section>
                <h3>CRM deal</h3>
                {link.deal ? (
                  <DealSummary deal={link.deal} />
                ) : (
                  <>
                    <References items={link.crm_deals} />
                    {!link.crm_deals.length && (
                      <p>No deal references available.</p>
                    )}
                  </>
                )}
              </section>
              {project && (
                <ClientDataSection
                  projectId={project.id}
                  data={link.client_data}
                  canRead={!!canAnalyze}
                  hasDeal={!!link.deal}
                  onLink={(value) =>
                    setLink((v) =>
                      v ? { ...value, client_data: v.client_data } : v,
                    )
                  }
                  onScanned={(value) =>
                    setLink((v) => (v ? { ...v, client_data: value } : v))
                  }
                />
              )}
              {link.workdrive_folders.length > 0 && (
                <section>
                  <h3>WorkDrive folders</h3>
                  <References items={link.workdrive_folders} />
                </section>
              )}
              {link.issues.length > 0 && (
                <div className="project-source-notice">
                  <strong>Some data is unavailable</strong>
                  <p>
                    Last available references are retained when a source cannot
                    refresh.
                  </p>
                  <ul>
                    {link.issues.map((v, i) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                </div>
              )}
              {link.workdrive_folders.length > 0 && (
                <section>
                  <h3>Files</h3>
                  {canRead ? (
                    <>
                      <Select
                        aria-label="WorkDrive folder"
                        value={folder}
                        disabled={loadingFiles || busy}
                        options={link.workdrive_folders.map((f) => ({
                          value: f.id,
                          label: f.name,
                        }))}
                        onValueChange={setFolder}
                      />
                      {loadingFiles && <p role="status">Loading files...</p>}
                      {fileError && (
                        <p role="alert" className="form-error">
                          {fileError}
                        </p>
                      )}
                      <References items={files} />
                      {!loadingFiles && !fileError && !files.length && (
                        <p>No files were returned in this folder.</p>
                      )}
                      {more && (
                        <Button
                          variant="outline"
                          disabled={loadingFiles || busy}
                          onClick={() => void loadMore()}
                        >
                          Load more files
                        </Button>
                      )}
                    </>
                  ) : (
                    <p>
                      Live Zoho access requires Chat permission on your account.
                    </p>
                  )}
                </section>
              )}
              <p className="form-note">
                Files stay in Zoho. Use the project assistant to work with these
                IDs through the available MCP tools.
              </p>
            </>
          )}
        </DialogBody>
        <DialogFooter>
          {canRead && (
            <Button
              variant="outline"
              disabled={busy || !link}
              onClick={() => void refresh()}
            >
              Refresh from Zoho
            </Button>
          )}
          <Button disabled={busy} onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
export default function ZohoProjectButton({
  project,
  label = "Zoho data",
}: {
  project: Project;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!project.zoho_link) return null;
  return (
    <>
      <Button
        variant="outline"
        className="zoho-data-button"
        aria-label="Zoho project data"
        title="Zoho project data: deal, folders and files"
        onClick={() => setOpen(true)}
      >
        <Link2 size={16} />
        <span>{label}</span>
      </Button>
      {open && (
        <ZohoProjectDialog
          key={project.id}
          project={project}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
