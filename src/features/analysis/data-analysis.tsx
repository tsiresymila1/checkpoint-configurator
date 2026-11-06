import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowUp,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  RefreshCw,
  Sparkles,
  Table2,
  TriangleAlert,
} from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import type { ClientData, Project } from "@/types";
import { ChartView } from "./charts";
import {
  availability,
  chartTable,
  describeProfile,
  isAnalyzable,
  layoutFor,
  promptLibrary,
  toCsv,
  type AnalysisResult,
  type Cell,
  type Chart,
  type FileProfile,
  type SourceFile,
} from "./analysis-model";
import { runAnalysis, sampleEmptyFolders, sampleFiles, sampleProfile } from "./analysis-api";
import { readProfile } from "./analysis-client";
import "./analysis.css";

const cellStyle = (cell: Cell) =>
  ({ "--c": cell.c, "--r": cell.r, "--n": cell.n }) as CSSProperties;

function FileIcon({ ext }: { ext: string }) {
  const e = ext.toLowerCase();
  if (["xlsx", "xlsm", "xls"].includes(e))
    return <img className="an-file-icon" src="/brand/file-xlsx.svg" alt="" />;
  if (e === "pdf") return <img className="an-file-icon" src="/brand/file-pdf.svg" alt="" />;
  return e === "csv" || e === "tsv" ? (
    <FileSpreadsheet className="an-file-icon an-glyph" aria-hidden="true" />
  ) : (
    <FileText className="an-file-icon an-glyph" aria-hidden="true" />
  );
}

function ChartCard({ chart, cell }: { chart: Chart; cell: Cell }) {
  const [table, setTable] = useState(false);
  const data = useMemo(() => chartTable(chart), [chart]);
  function download() {
    const url = URL.createObjectURL(new Blob([toCsv(data)], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${chart.id}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <article className="an-card an-item an-chart" style={cellStyle(cell)}>
      <div className="an-head">
        <h2>{chart.title}</h2>
        {chart.kind === "bars" && (
          <div className="an-legend" aria-label="Legend">
            {chart.series.map((s, i) => (
              <span key={s.name}>
                <i style={{ background: `var(--an-c${i + 1})` }} />
                {s.name}
              </span>
            ))}
          </div>
        )}
        {chart.kind === "heat" && (
          <div className="an-legend" aria-label="Legend">
            <span>Fewer</span>
            <span className="an-ramp" aria-hidden="true">
              {[0.12, 0.45, 0.8, 1].map((o) => (
                <i key={o} style={{ background: "var(--an-c1)", opacity: o }} />
              ))}
            </span>
            <span>More</span>
          </div>
        )}
        {chart.kind !== "bars" && chart.kind !== "heat" && <span />}
        <div className="an-tools">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={table ? "Show chart" : "Show table"}
            aria-pressed={table}
            title={table ? "Show chart" : "Show table"}
            onClick={() => setTable((v) => !v)}
          >
            <Table2 />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Download CSV" title="Download CSV" onClick={download}>
            <Download />
          </Button>
        </div>
      </div>
      <p className="an-why">
        <Sparkles aria-hidden="true" />
        {chart.insight}
      </p>
      {table ? (
        <div className="an-table-wrap">
          <table className="an-table">
            <thead>
              <tr>
                {data.head.map((h, i) => (
                  <th key={i}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.body.map((row, i) => (
                <tr key={i}>
                  {row.map((value, j) => (
                    <td key={j}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ChartView chart={chart} />
      )}
    </article>
  );
}

type ProfileState = { state: "loading" | "done" | "error"; profile?: FileProfile; error?: string };

function emptyFolders(scan: ClientData | null) {
  if (!scan) return [];
  const used = new Set(scan.files.map((f) => f.folder));
  return scan.folders
    .map((f) => f.path)
    .filter((path) => ![...used].some((folder) => folder === path || folder.startsWith(path + "/")))
    .slice(0, 6);
}

export default function DataAnalysis({ project }: { project: Project }) {
  const link = project.zoho_link;
  const [scan, setScan] = useState<ClientData | null>(link?.client_data ?? null),
    [scanning, setScanning] = useState(false),
    [error, setError] = useState(""),
    [sample, setSample] = useState(false),
    [selected, setSelected] = useState<Set<string>>(new Set()),
    [prompt, setPrompt] = useState(""),
    [step, setStep] = useState<string | null>(null),
    [result, setResult] = useState<AnalysisResult | null>(null),
    [profiles, setProfiles] = useState<Record<string, ProfileState>>({});
  const input = useRef<HTMLInputElement>(null);
  const files: SourceFile[] = sample ? sampleFiles : (scan?.files ?? []);
  const empty = sample ? sampleEmptyFolders : emptyFolders(scan);
  const chosen = files.filter((f) => selected.has(f.id) && isAnalyzable(f));

  useEffect(() => {
    let live = true;
    void api<ClientData | null>(`/projects/${project.id}/zoho/client-data`)
      .then((value) => live && value && setScan(value))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [project.id]);
  useEffect(() => {
    const onScanned = (event: Event) => {
      const detail = (event as CustomEvent<{ projectId: string; value: ClientData }>).detail;
      if (detail.projectId === project.id) setScan(detail.value);
    };
    window.addEventListener("client-data:scanned", onScanned);
    return () => window.removeEventListener("client-data:scanned", onScanned);
  }, [project.id]);
  useEffect(() => {
    setSelected(new Set(files.filter(isAnalyzable).map((f) => f.id)));
    setResult(null);
    setProfiles({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sample, scan]);

  async function scanFolder() {
    setScanning(true);
    setError("");
    try {
      setScan(await api<ClientData>(`/projects/${project.id}/zoho/client-data/refresh`, json({})));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setScanning(false);
    }
  }
  async function readFiles() {
    const todo = chosen;
    setError("");
    setProfiles((current) => ({
      ...current,
      ...Object.fromEntries(todo.map((f) => [f.id, { state: "loading" } as ProfileState])),
    }));
    for (const file of todo) {
      try {
        const profile = sample ? await sampleProfile(file) : await readProfile(project.id, file.id);
        setProfiles((current) => ({ ...current, [file.id]: { state: "done", profile } }));
      } catch (e) {
        setProfiles((current) => ({
          ...current,
          [file.id]: { state: "error", error: (e as Error).message },
        }));
      }
    }
  }
  async function run() {
    if (!chosen.length || !prompt.trim() || step) return;
    setResult(null);
    setError("");
    setStep("Starting");
    try {
      setResult(await runAnalysis(prompt.trim(), chosen, setStep));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStep(null);
    }
  }
  const layout = result && layoutFor(result.kpis.length, result.charts.length);
  const deal = link?.deal;

  return (
    <div className="main-content analysis-page an">
      <div className="page-heading">
        <div>
          <h1>Data & Operation Analysis</h1>
          <p>
            {project.name}
            {deal?.pipeline ? ` · ${deal.pipeline}` : ""}
            {deal?.stage ? ` · ${deal.stage}` : ""}
          </p>
        </div>
        <Button variant="outline" disabled={scanning} onClick={() => void scanFolder()}>
          {scanning ? <Loader2 className="an-spin" /> : <FolderOpen />}
          {scanning ? "Scanning..." : "Scan Client Data"}
        </Button>
      </div>
      {error && (
        <p className="an-error" role="alert">
          {error}
        </p>
      )}

      <div className="an-shell">
        <aside className="an-rail" aria-label="Data sources">
          <h2>Sources</h2>
          {!files.length && (
            <div className="an-empty">
              <p>
                {!scan
                  ? "Client Data has not been scanned yet."
                  : scan.status === "found"
                    ? "No files yet. Folders appear as files are added to Client Data."
                    : scan.message}
              </p>
              {!scan && !deal && <p>A CRM deal is needed to locate the project folder.</p>}
              <Button variant="outline" size="sm" onClick={() => setSample(true)}>
                Preview with sample data
              </Button>
            </div>
          )}
          <div className="an-list">
            {files.map((file) => {
              const ok = isAnalyzable(file),
                on = selected.has(file.id) && ok;
              const state = profiles[file.id];
              return (
                <div key={file.id} className="an-file-wrap">
                <button
                  type="button"
                  className="an-file"
                  data-on={on}
                  disabled={!ok}
                  aria-pressed={ok ? on : undefined}
                  onClick={() =>
                    setSelected((current) => {
                      const next = new Set(current);
                      if (next.has(file.id)) next.delete(file.id);
                      else next.add(file.id);
                      return next;
                    })
                  }
                >
                  <FileIcon ext={file.ext} />
                  <span>
                    <b>{file.name}</b>
                    <small>
                      {!ok
                        ? "Readable, not analyzed"
                        : state?.state === "loading"
                          ? "Reading..."
                          : state?.state === "error"
                            ? state.error
                            : state?.profile
                              ? describeProfile(state.profile)
                              : file.folder || "Client Data"}
                    </small>
                  </span>
                  <i className="an-check" aria-hidden="true" />
                </button>
                {state?.profile && (
                  <details className="an-cols">
                    <summary>Columns</summary>
                    {state.profile.tables.map((table) => (
                      <div key={table.name}>
                        {state.profile!.tables.length > 1 && <b>{table.name}</b>}
                        <ul>
                          {table.columns.map((column) => (
                            <li key={column.name}>
                              <span>{column.name}</span>
                              <em>{column.type}</em>
                              {column.nulls > 0 && <small>{column.nulls.toLocaleString("en-US")} empty</small>}
                            </li>
                          ))}
                        </ul>
                        {table.truncated && <small>Only the first rows were read.</small>}
                      </div>
                    ))}
                  </details>
                )}
                </div>
              );
            })}
            {empty.map((folder) => (
              <div key={folder} className="an-file an-off">
                <FolderOpen className="an-file-icon an-glyph" aria-hidden="true" />
                <span>
                  <b>{folder}</b>
                  <small>Empty for now</small>
                </span>
                <i />
              </div>
            ))}
          </div>
          {chosen.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={chosen.some((f) => profiles[f.id]?.state === "loading")}
              onClick={() => void readFiles()}
            >
              {chosen.some((f) => profiles[f.id]?.state === "loading") ? (
                <Loader2 className="an-spin" />
              ) : (
                <FileSpreadsheet />
              )}
              {chosen.every((f) => profiles[f.id]?.state === "done") ? "Read files again" : "Read files"}
            </Button>
          )}
          {sample && (
            <Button variant="ghost" size="sm" onClick={() => setSample(false)}>
              Leave sample data
            </Button>
          )}
        </aside>

        <section className="an-work">
          <div className="an-stage">
            <form
              className="an-pill"
              onSubmit={(e) => {
                e.preventDefault();
                void run();
              }}
            >
              <Sparkles aria-hidden="true" />
              <input
                ref={input}
                aria-label="Ask about your data"
                placeholder="Ask about your data, or pick a prompt below"
                value={prompt}
                maxLength={1000}
                onChange={(e) => setPrompt(e.target.value)}
              />
              <Button type="submit" className="an-run" disabled={!chosen.length || !prompt.trim() || !!step}>
                {step ? <Loader2 className="an-spin" /> : null}
                Run analysis
                {!step && <ArrowUp />}
              </Button>
            </form>
            <div className="an-chips" aria-label="Suggested prompts">
              {promptLibrary.map((template) => {
                const state = availability(template, chosen);
                return (
                  <button
                    key={template.id}
                    type="button"
                    className="an-chip"
                    disabled={!state.ok}
                    title={state.ok ? template.text : `Needs ${state.missing.join(", ")} files`}
                    onClick={() => {
                      setPrompt(template.text);
                      input.current?.focus();
                    }}
                  >
                    <i>{template.group}</i>
                    {template.label}
                  </button>
                );
              })}
            </div>
          </div>

          {(step || result) && (
            <div className="an-runbar" role="status" aria-live="polite">
              {step ? (
                <span className="an-running">
                  <Loader2 className="an-spin" aria-hidden="true" />
                  {step}...
                </span>
              ) : (
                result?.steps.map((s) => <span key={s}>{s}</span>)
              )}
            </div>
          )}
          {result?.sample && (
            <p className="an-sample" role="note">
              <TriangleAlert aria-hidden="true" />
              Sample results: the analysis engine is not connected yet, so these numbers are not
              computed from your files.
            </p>
          )}

          {result && layout && (
            <div className="an-bento">
              <ChartCard chart={result.charts[0]} cell={layout.charts[0]} />
              {result.kpis.slice(0, layout.kpis.length).map((kpi, i) => (
                <article key={kpi.id} className="an-card an-item an-kpi" style={cellStyle(layout.kpis[i])}>
                  <small>{kpi.label}</small>
                  <div>
                    <span className="an-num">{kpi.value}</span>
                    <small>{kpi.note}</small>
                  </div>
                </article>
              ))}
              {result.charts.slice(1).map((chart, i) => (
                <ChartCard key={chart.id} chart={chart} cell={layout.charts[i + 1]} />
              ))}
              <article className="an-card an-item an-method" style={cellStyle(layout.method)}>
                <h2>How it was computed</h2>
                <ul className="an-map">
                  {result.computation.mapping.map((m) => (
                    <li key={m.column}>
                      <code>{m.column}</code>
                      <span>to {m.as}</span>
                      <em data-status={m.status}>
                        {m.status === "matched" ? "Matched" : "Confirm"}
                      </em>
                    </li>
                  ))}
                </ul>
                <p>
                  {result.computation.method} Rows read: {result.computation.rows.toLocaleString("en-US")}.
                </p>
                <div>
                  <Button variant="outline" size="sm" disabled={!!step} onClick={() => void run()}>
                    <RefreshCw />
                    Re-run
                  </Button>
                </div>
              </article>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
