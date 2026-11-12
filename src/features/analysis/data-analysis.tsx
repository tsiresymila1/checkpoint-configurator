import { UsageLimits } from "@/features/chat/usage-limits";
import { useEffect, useRef, useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  ArrowUp,
  Sparkles,
} from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import type { ClientData, Project } from "@/types";
import { ReportView } from "./report-view";
import {
  describeProfile,
  isAnalyzable,
  type AnalysisResult,
  type FileProfile,
  type SourceFile,
} from "./analysis-model";
import { useProject } from "@/features/projects/project-provider";
import ZohoProjectButton from "@/features/projects/zoho-project-dialog";
import {
  analysisStatus,
  listSamples,
  MAX_FILES,
  readProfile,
  type SampleSet,
  runAnalysis,
  type AnalysisStatus,
} from "./analysis-client";
import {
  initialLanguage,
  PRESETS,
  rememberLanguage,
  type PresetLanguage,
} from "./analysis-presets";
import "./analysis.css";

function FileIcon({ ext }: { ext: string }) {
  const e = ext.toLowerCase();
  if (["xlsx", "xlsm", "xls"].includes(e))
    return <img className="an-file-icon" src="/brand/file-xlsx.svg" alt="" />;
  if (e === "pdf")
    return <img className="an-file-icon" src="/brand/file-pdf.svg" alt="" />;
  return e === "csv" || e === "tsv" ? (
    <FileSpreadsheet className="an-file-icon an-glyph" aria-hidden="true" />
  ) : (
    <FileText className="an-file-icon an-glyph" aria-hidden="true" />
  );
}

type ProfileState = {
  state: "loading" | "done" | "error";
  profile?: FileProfile;
  error?: string;
};

function emptyFolders(scan: ClientData | null) {
  if (!scan) return [];
  const used = new Set(scan.files.map((f) => f.folder));
  return (
    scan.folders
      .map((f) => f.path)
      // Working folders such as .codex-build are not client data.
      .filter((path) => !path.split("/").some((part) => part.startsWith(".")))
      .filter(
        (path) =>
          ![...used].some(
            (folder) => folder === path || folder.startsWith(path + "/"),
          ),
      )
      .slice(0, 6)
  );
}

export default function DataAnalysis({ project }: { project: Project }) {
  const link = project.zoho_link;
  const [scan, setScan] = useState<ClientData | null>(
      link?.client_data ?? null,
    ),
    [scanning, setScanning] = useState(false),
    [error, setError] = useState(""),
    [sample, setSample] = useState(false),
    [sets, setSets] = useState<SampleSet[]>([]),
    [setId, setSetId] = useState(""),
    [selected, setSelected] = useState<Set<string>>(new Set()),
    [profiles, setProfiles] = useState<Record<string, ProfileState>>({});
  const { refreshActiveTool } = useProject();
  const [result, setResult] = useState<AnalysisResult | null>(null),
    [status, setStatus] = useState<AnalysisStatus | null>(null),
    [prompt, setPrompt] = useState(""),
    [model, setModel] = useState(""),
    [running, setRunning] = useState(false),
    [seconds, setSeconds] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const [language, setLanguage] = useState<PresetLanguage>(initialLanguage);
  const activePreset = PRESETS.find((p) => p.prompt[language] === prompt);
  // A ready-made request follows the language switch; a request the user wrote is left alone.
  const changeLanguage = (next: PresetLanguage) => {
    const current = PRESETS.find((p) => p.prompt[language] === prompt);
    setLanguage(next);
    rememberLanguage(next);
    if (current) setPrompt(current.prompt[next]);
  };
  // The field grows with its text, up to a few lines.
  useEffect(() => {
    const field = input.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, 120)}px`;
  }, [prompt, status]);
  const set = sets.find((s) => s.id === setId) ?? sets[0];
  const files: SourceFile[] = sample ? (set?.files ?? []) : (scan?.files ?? []);
  const empty = sample ? [] : emptyFolders(scan);
  const chosen = files.filter((f) => selected.has(f.id) && isAnalyzable(f));
  const picked = status?.models.find((m) => m.value === model),
    connections = [
      ...new Map((status?.models ?? []).map((m) => [m.connection_id, m])).values(),
    ],
    siblings = (status?.models ?? []).filter(
      (m) => m.connection_id === picked?.connection_id,
    );
  const analyzable = files.filter(isAnalyzable).length;
  const tooMany = chosen.length > MAX_FILES;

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
      const detail = (
        event as CustomEvent<{ projectId: string; value: ClientData }>
      ).detail;
      if (detail.projectId === project.id) setScan(detail.value);
    };
    window.addEventListener("client-data:scanned", onScanned);
    return () => window.removeEventListener("client-data:scanned", onScanned);
  }, [project.id]);
  useEffect(() => {
    let live = true;
    void analysisStatus(project.id)
      .then((value) => {
        if (!live) return;
        setStatus(value);
        setModel(
          (current) =>
            current ||
            (value.models.find((m) => m.default) ?? value.models[0])?.value ||
            "",
        );
      })
      .catch(() => live && setStatus({ enabled: false, models: [] }));
    return () => {
      live = false;
    };
  }, [project.id]);
  useEffect(() => {
    let live = true;
    void listSamples(project.id)
      .then((value) => live && setSets(value))
      .catch(() => live && setSets([]));
    return () => {
      live = false;
    };
  }, [project.id]);
  useEffect(() => {
    if (!running) return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((v) => v + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  useEffect(() => {
    // Everything is preselected, up to what one analysis takes: a sample set says which files.
    const usable = files.filter(isAnalyzable),
      advised = usable.filter((f) => (f as { selected?: boolean }).selected);
    setSelected(
      new Set(
        (advised.length ? advised : usable).slice(0, MAX_FILES).map((f) => f.id),
      ),
    );
    setProfiles({});
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sample, set?.id, scan]);

  async function scanFolder() {
    setScanning(true);
    setError("");
    try {
      setScan(
        await api<ClientData>(
          `/projects/${project.id}/zoho/client-data/refresh`,
          json({}),
        ),
      );
      // The server looks the CRM deal up when the project had none: show it.
      if (!link?.deal) await refreshActiveTool().catch(() => undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setScanning(false);
    }
  }
  async function run() {
    const text = prompt.trim();
    if (!text || !chosen.length || running) return;
    setRunning(true);
    setError("");
    setResult(null);
    try {
      setResult(
        await runAnalysis(
          project.id,
          text,
          chosen.map((f) => f.id),
          model,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }
  async function readFiles() {
    const todo = chosen;
    setError("");
    setProfiles((current) => ({
      ...current,
      ...Object.fromEntries(
        todo.map((f) => [f.id, { state: "loading" } as ProfileState]),
      ),
    }));
    for (const file of todo) {
      try {
        const profile = await readProfile(project.id, file.id);
        setProfiles((current) => ({
          ...current,
          [file.id]: { state: "done", profile },
        }));
      } catch (e) {
        setProfiles((current) => ({
          ...current,
          [file.id]: { state: "error", error: (e as Error).message },
        }));
      }
    }
  }
  const deal = sample ? set?.deal : link?.deal;
  return (
    <div className="main-content analysis-page an">
      <div className="page-heading">
        <div>
          <h1>Data & Operation Analysis</h1>
          <p>
            {sample
              ? `Sample data · ${[deal?.number, deal?.name].filter(Boolean).join(" · ")}`
              : project.name}
            {deal?.pipeline ? ` · ${deal.pipeline}` : ""}
            {deal?.stage ? ` · ${deal.stage}` : ""}
          </p>
        </div>
        <div className="an-heading-actions">
          <ZohoProjectButton project={project} label="Zoho project data" />
          <Button
            variant="outline"
            disabled={scanning}
            onClick={() => void scanFolder()}
          >
            {scanning ? <Loader2 className="an-spin" /> : <FolderOpen />}
            {scanning ? "Scanning..." : "Scan Client Data"}
          </Button>
        </div>
      </div>
      {error && (
        <p className="an-error" role="alert">
          {error}
        </p>
      )}

      <div className="an-scroll">
        <div className="an-flow">
          <section className="an-sources" aria-label="Data sources">
            {!files.length && (
              <div className="an-empty">
                <p>
                  {!scan
                    ? "Client Data has not been scanned yet."
                    : scan.status === "found"
                      ? "No files yet. Folders appear as files are added to Client Data."
                      : scan.message}
                </p>
                {!scan && !deal && (
                  <p>A CRM deal is needed to locate the project folder.</p>
                )}
                {sets.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSample(true)}
                  >
                    Use sample data
                  </Button>
                )}
              </div>
            )}
            {sample && (
              <div
                className="an-samples"
                role="radiogroup"
                aria-label="Sample data set"
              >
                {sets.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={item.id === set?.id}
                    data-on={item.id === set?.id}
                    disabled={running}
                    onClick={() => setSetId(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            {(files.length > 0 || empty.length > 0) && (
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
                              ? "Not analyzed yet"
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
                              {state.profile!.tables.length > 1 && (
                                <b>{table.name}</b>
                              )}
                              <ul>
                                {table.columns.map((column) => (
                                  <li key={column.name}>
                                    <span>{column.name}</span>
                                    <em>{column.type}</em>
                                    {column.nulls > 0 && (
                                      <small>
                                        {column.nulls.toLocaleString("en-US")}{" "}
                                        empty
                                      </small>
                                    )}
                                  </li>
                                ))}
                              </ul>
                              {table.truncated && (
                                <small>Only the first rows were read.</small>
                              )}
                            </div>
                          ))}
                        </details>
                      )}
                    </div>
                  );
                })}
                {empty.map((folder) => (
                  <div key={folder} className="an-file an-off">
                    <FolderOpen
                      className="an-file-icon an-glyph"
                      aria-hidden="true"
                    />
                    <span>
                      <b>{folder}</b>
                      <small>Empty for now</small>
                    </span>
                    <i />
                  </div>
                ))}
              </div>
            )}
            <div className="an-source-actions">
              {chosen.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={chosen.some(
                    (f) => profiles[f.id]?.state === "loading",
                  )}
                  onClick={() => void readFiles()}
                >
                  {chosen.some((f) => profiles[f.id]?.state === "loading") ? (
                    <Loader2 className="an-spin" />
                  ) : (
                    <FileSpreadsheet />
                  )}
                  {chosen.every((f) => profiles[f.id]?.state === "done")
                    ? "Read files again"
                    : "Read files"}
                </Button>
              )}
              {sample ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={running}
                  onClick={() => setSample(false)}
                >
                  Leave sample data
                </Button>
              ) : (
                files.length > 0 &&
                sets.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={running}
                    onClick={() => setSample(true)}
                  >
                    Use sample data
                  </Button>
                )
              )}
            </div>
          </section>

          {files.length > 0 && (
            <section className="an-ask">
              {status?.enabled ? (
                <>
                  <div
                    className="an-presets"
                    role="group"
                    aria-label="Ready-made requests"
                  >
                    {PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="an-preset"
                        data-on={activePreset?.id === preset.id}
                        aria-pressed={activePreset?.id === preset.id}
                        disabled={running}
                        title={preset.prompt[language]}
                        onClick={() => {
                          setPrompt(preset.prompt[language]);
                          input.current?.focus();
                        }}
                      >
                        {preset.label[language]}
                      </button>
                    ))}
                    <span
                      className="an-lang"
                      role="group"
                      aria-label="Language of the requests and the report"
                    >
                      {(["fr", "en"] as const).map((value) => (
                        <button
                          key={value}
                          type="button"
                          data-on={language === value}
                          aria-pressed={language === value}
                          disabled={running}
                          onClick={() => changeLanguage(value)}
                        >
                          {value.toUpperCase()}
                        </button>
                      ))}
                    </span>
                  </div>
                  <form
                    className="an-pill"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run();
                    }}
                  >
                    <Sparkles aria-hidden="true" />
                    <textarea
                      ref={input}
                      rows={1}
                      aria-label="What should be analyzed"
                      placeholder={
                        language === "fr"
                          ? "Choisis une demande ci-dessus ou écris la tienne"
                          : "Pick a request above or write your own"
                      }
                      value={prompt}
                      maxLength={1000}
                      disabled={running}
                      onChange={(e) => setPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        // Enter sends, Shift+Enter adds a line.
                        if (
                          e.key === "Enter" &&
                          !e.shiftKey &&
                          !e.nativeEvent.isComposing
                        ) {
                          e.preventDefault();
                          if (
                            prompt.trim() &&
                            chosen.length &&
                            !tooMany &&
                            !running
                          )
                            void run();
                        }
                      }}
                    />
                    {connections.length > 1 && (
                      <select
                        aria-label="Model connection"
                        value={picked?.connection_id ?? ""}
                        disabled={running}
                        onChange={(e) => {
                          const next = status.models.filter(
                            (m) => m.connection_id === e.target.value,
                          );
                          setModel(
                            (next.find((m) => m.default) ?? next[0])?.value ??
                              "",
                          );
                        }}
                      >
                        {connections.map((m) => (
                          <option key={m.connection_id} value={m.connection_id}>
                            {m.connection_name}
                          </option>
                        ))}
                      </select>
                    )}
                    {picked?.kind.startsWith("cli_") && (
                      <UsageLimits
                        connectionId={picked.connection_id}
                        variant="menu"
                      />
                    )}
                    {siblings.length > 1 && (
                      <select
                        aria-label="Model"
                        value={model}
                        disabled={running}
                        onChange={(e) => setModel(e.target.value)}
                      >
                        {siblings.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.model_name}
                          </option>
                        ))}
                      </select>
                    )}
                    <Button
                      type="submit"
                      className="an-run"
                      disabled={
                        running || !prompt.trim() || !chosen.length || tooMany
                      }
                    >
                      {running ? <Loader2 className="an-spin" /> : <ArrowUp />}
                      Analyze
                    </Button>
                  </form>
                  {!running && tooMany && (
                    <p className="an-hint" role="alert">
                      {`At most ${MAX_FILES} files can be analyzed together: unselect ${chosen.length - MAX_FILES}.`}
                    </p>
                  )}
                  {!running && !chosen.length && (
                    <p className="an-hint">
                      {analyzable
                        ? "Select at least one file above to analyze."
                        : "Nothing to analyze yet: only CSV and Excel files can be analyzed, and none is in Client Data. PDFs and images are not read yet."}
                    </p>
                  )}
                  {running && (
                    <p className="an-running" role="status" aria-live="polite">
                      <Loader2 className="an-spin" aria-hidden="true" />
                      Analyzing {chosen.length} file
                      {chosen.length === 1 ? "" : "s"}... {seconds}s. This can
                      take a few minutes.
                    </p>
                  )}
                </>
              ) : (
                <p className="an-hint">
                  {status
                    ? "AI analysis is not enabled on this server."
                    : "Checking analysis availability..."}
                </p>
              )}
            </section>
          )}

          {result && <ReportView result={result} />}
        </div>
      </div>
    </div>
  );
}
