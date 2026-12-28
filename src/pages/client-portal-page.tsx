import { ExternalLink, RefreshCw, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { Pagination, useTablePage } from "@/features/tables/pagination";

type PortalProject = {
  id: string;
  deal: string;
  name: string;
  client: string;
  city: string;
  status: "Completed" | "In progress";
  /** The stage in progress; empty when the project has no stages or all are done. */
  step: string;
  stepsDone: number;
  steps: number;
  docsPublished: number;
  docsPending: number;
  issuesOpen: number;
  tasksOpen: number;
  tasksLate: number;
  paymentsLate: number;
  url: string;
};
const count = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** What someone at Checkpoint has to do on this project. */
function waiting(p: PortalProject) {
  return [
    p.docsPending && `${count(p.docsPending, "document")} to approve`,
    p.issuesOpen && `${count(p.issuesOpen, "open problem")}`,
    p.tasksLate && `${count(p.tasksLate, "late task")}`,
    p.paymentsLate && `${count(p.paymentsLate, "late payment")}`,
  ].filter((x): x is string => !!x);
}

export default function ClientPortalPage() {
  const { user } = useAuth();
  const admin = user?.role === "admin";
  const [data, setData] = useState<{ url: string; projects: PortalProject[] } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api("/portal/projects"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (admin) void load();
  }, [admin, load]);
  const projects = data?.projects ?? [];
  const words = query.trim().toLowerCase();
  // The ones with something to do come first.
  const filtered = projects
    .filter((p) => `${p.deal} ${p.name} ${p.client} ${p.city}`.toLowerCase().includes(words))
    .sort((a, b) => Number(waiting(b).length > 0) - Number(waiting(a).length > 0));
  const pagination = useTablePage(filtered, query);
  if (!admin) return <Navigate to="/workspaces" replace />;
  return (
    <div className="workspace-page">
      <div className="workspace-page-title">
        <div>
          <h1>Client portal</h1>
          <p>The projects your clients can open, and what is waiting on each one.</p>
        </div>
        {data && (
          <Button asChild variant="outline">
            <a href={data.url} target="_blank" rel="noreferrer">
              <ExternalLink size={16} /> Open the portal
            </a>
          </Button>
        )}
      </div>
      {error && (
        <div className="message error" role="alert">
          {error}
          <Button variant="ghost" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}
      {data && (
        <div className="workspace-list-toolbar">
          <div className="workspace-search">
            <Search size={17} />
            <Input
              aria-label="Search portal projects"
              placeholder="Search a deal, project, client or city..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <span>{count(projects.length, "project")}</span>
          <Button variant="ghost" size="sm" disabled={loading} onClick={() => void load()}>
            <RefreshCw size={15} /> Refresh
          </Button>
        </div>
      )}
      {(data || loading) && (
        <div className="workspace-list portal-list">
          <div className="workspace-list-head portal-list-row">
            <span>Project</span>
            <span>Progress</span>
            <span>To do</span>
            <span />
          </div>
          {!data ? (
            <p className="list-loading" role="status">
              Loading the portal projects...
            </p>
          ) : (
            pagination.visible.map((p) => {
              const todo = waiting(p);
              return (
                <div className="workspace-row portal-list-row" key={p.id}>
                  <span className="portal-list-name">
                    <strong>{p.name}</strong>
                    <small>{[p.deal, p.client, p.city].filter(Boolean).join(" · ")}</small>
                  </span>
                  <span className="portal-list-name">
                    <span>{p.step || p.status}</span>
                    <small>
                      {p.steps ? `${p.stepsDone} of ${count(p.steps, "stage")} done` : "No stages yet"}
                      {" · "}
                      {count(p.docsPublished, "document")} shown
                    </small>
                  </span>
                  <span className={todo.length ? "portal-list-todo" : "portal-list-clear"}>
                    {todo.length ? todo.join(", ") : "Nothing waiting"}
                  </span>
                  <Button asChild variant="ghost" size="sm">
                    <a href={p.url} target="_blank" rel="noreferrer" aria-label={`Open ${p.name} in the portal`}>
                      Open <ExternalLink size={14} />
                    </a>
                  </Button>
                </div>
              );
            })
          )}
          {data && !filtered.length && (
            <div className="workspace-empty">
              <h2>{projects.length ? "No matching project" : "No project in the portal yet"}</h2>
              <p>{projects.length ? "Try another deal number, client or city." : "Add a project in the portal, or import it from Zoho."}</p>
            </div>
          )}
        </div>
      )}
      <Pagination total={filtered.length} label="Portal projects" busy={loading} {...pagination} />
    </div>
  );
}
