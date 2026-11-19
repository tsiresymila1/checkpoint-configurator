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
import type { Project, ZohoSelection } from "@/types";
import { useAuth } from "@/features/auth/auth-provider";
import { Link } from "react-router";
import { Loader2 } from "lucide-react";
type Capabilities = {
  ready: boolean;
  /** The CRM deals tool is enabled: projects are made from deals. */
  deals?: boolean;
  configured: boolean;
  missing: string[];
  error?: string;
};
type Deal = {
  id: string;
  name: string;
  account_name: string;
  deal_number: string;
  /** The name of the deal's Zoho Projects project: "D-0021 - Account - Deal". */
  project_name: string;
  stage: string;
};
type Page = { items: Deal[]; page: number; has_more: boolean };
// "D-0021 - Account - Deal", as the projects were named before.
const dealLabel = (d: Deal) =>
  d.project_name ||
  [d.deal_number, d.account_name, d.name].filter(Boolean).join(" - ");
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
    [deals, setDeals] = useState<Deal[]>([]),
    [selected, setSelected] = useState(""),
    [page, setPage] = useState(1),
    [more, setMore] = useState(false),
    // What the user typed in the deal search: it is looked up in Zoho, not only in the loaded list.
    [term, setTerm] = useState(""),
    [searching, setSearching] = useState(false);
  useEffect(() => {
    if (open) {
      setMode("local");
      setLoading(false);
      setName("");
      setError("");
      setSelected("");
      setCap(null);
      setDeals([]);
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
      .then((c) => {
        if (live) setCap(c);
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
    if (!open || mode !== "zoho" || !cap?.deals) return;
    let live = true;
    setPage(1);
    setMore(false);
    setLoading(true);
    setError("");
    void api<Page>(
      `/projects/sources/zoho/deals?page=1&search=${encodeURIComponent(term)}`,
    )
      .then((p) => {
        if (live) {
          setDeals(p.items);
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
  }, [open, mode, cap, term]);
  const requestScope = useRef("");
  requestScope.current = `${open}:${mode}:${term}`;
  async function loadMore() {
    const scope = requestScope.current;
    setLoading(true);
    setError("");
    try {
      const p = await api<Page>(
        `/projects/sources/zoho/deals?page=${page + 1}&search=${encodeURIComponent(term)}`,
      );
      if (scope !== requestScope.current) return;
      setDeals((v) => [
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
    ? "Searching Zoho deals..."
    : !cap
    ? "Connecting to Zoho..."
    : !deals.length
      ? "Loading Zoho deals..."
      : "Loading more deals...";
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
            Create an independent project or make one from a Zoho CRM deal.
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
                    ? { deal_id: selected }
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
                From a Zoho deal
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
                {cap && !cap.deals && (
                  <div className="project-source-notice" role="status">
                    <strong>Zoho integration is not ready</strong>
                    <p>
                      {cap.error ??
                        (cap.configured === false
                          ? "Ask an administrator to configure the Zoho MCP connection."
                          : "Enable the read-only CRM deals tool (Get deals records) in Zoho MCP.")}
                    </p>
                    {user?.role === "admin" && (
                      <Link to="/admin/connections">Manage connections</Link>
                    )}
                  </div>
                )}
                {cap?.deals && (
                  <>
                    <label>
                      Zoho deal
                      <Combobox
                        aria-label="Zoho deal"
                        value={selected}
                        disabled={(loading && !searching) || busy}
                        placeholder={
                          loading && !deals.length
                            ? "Loading deals..."
                            : "Choose a deal"
                        }
                        searchPlaceholder="Search by deal number, account or name"
                        searching={loading}
                        onSearch={(q) => {
                          if (q === term) return;
                          setSearching(true);
                          setTerm(q);
                        }}
                        emptyText="No deal matches"
                        options={deals.map((d) => ({
                          value: d.id,
                          label: dealLabel(d),
                        }))}
                        footer={
                          more && (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={loading || busy}
                              onClick={() => void loadMore()}
                            >
                              Load more deals
                            </Button>
                          )
                        }
                        onValueChange={(id) => {
                          setSelected(id);
                          const deal = deals.find((d) => d.id === id);
                          setName(deal ? dealLabel(deal).slice(0, 120) : "");
                        }}
                      />
                    </label>
                    {!loading && !deals.length && !term && (
                      <p>No deals were returned from Zoho CRM.</p>
                    )}
                    <p className="form-note">
                      The project is linked to the deal. Its Client Data folder
                      is found in WorkDrive from the deal's pipeline and name.
                      Access depends on the read-only tools enabled in Zoho MCP.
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
              (mode === "zoho" && (!cap?.deals || !selected))
            }
          >
            {busy ? "Creating..." : "Create project"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
