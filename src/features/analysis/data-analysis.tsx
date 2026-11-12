import { useEffect, useState } from "react";
import { FolderOpen, Loader2 } from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import type { ClientData, Project } from "@/types";
import { isAnalyzable, type SourceFile } from "./analysis-model";
import { useProject } from "@/features/projects/project-provider";
import ZohoProjectButton from "@/features/projects/zoho-project-dialog";
import {
  analysisStatus,
  listSamples,
  MAX_FILES,
  readProfile,
  type AnalysisStatus,
  type SampleSet,
} from "./analysis-client";
import {
  initialLanguage,
  PRESETS,
  rememberLanguage,
  type PresetLanguage,
} from "./analysis-presets";
import { Composer } from "./composer";
import { emptyFolders, FilesPanel, type ProfileState } from "./files-panel";
import { Results } from "./results";
import { useAnalysisRuns } from "./use-analysis-runs";
import "./analysis.css";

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
  const [status, setStatus] = useState<AnalysisStatus | null>(null),
    [prompt, setPrompt] = useState(""),
    [model, setModel] = useState(""),
    [picked, setPicked] = useState<Set<string>>(new Set()),
    [language, setLanguage] = useState<PresetLanguage>(initialLanguage),
    [seconds, setSeconds] = useState(0);
  const runs = useAnalysisRuns(project.id, model);

  const set = sets.find((s) => s.id === setId) ?? sets[0];
  const files: SourceFile[] = sample ? (set?.files ?? []) : (scan?.files ?? []);
  const empty = sample ? [] : emptyFolders(scan);
  const chosen = files.filter((f) => selected.has(f.id) && isAnalyzable(f));
  const analyzable = files.filter(isAnalyzable).length;
  const deal = sample ? set?.deal : link?.deal;

  // Every ready-made request picked, in the order of the list, then the user's own.
  const jobs = [
    ...PRESETS.filter((p) => picked.has(p.id)).map((p) => p.prompt[language]),
    ...(prompt.trim() ? [prompt.trim()] : []),
  ].filter((text, i, all) => all.indexOf(text) === i);

  const changeLanguage = (next: PresetLanguage) => {
    // The ready-made requests follow the language when they run; the own request is left alone.
    setLanguage(next);
    rememberLanguage(next);
  };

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
    if (!runs.busy) return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((v) => v + 1), 1000);
    return () => clearInterval(timer);
  }, [runs.busy]);
  useEffect(() => {
    // Everything is preselected, up to what one analysis takes: a sample set says which files.
    const usable = files.filter(isAnalyzable),
      advised = usable.filter((f) => (f as { selected?: boolean }).selected);
    setSelected(
      new Set(
        (advised.length ? advised : usable)
          .slice(0, MAX_FILES)
          .map((f) => f.id),
      ),
    );
    setProfiles({});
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
  const finished = runs.items.filter(
    (i) => i.state === "done" || i.state === "error",
  ).length;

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

      <div className="an-layout">
        <FilesPanel
          files={files}
          empty={empty}
          selected={selected}
          chosen={chosen}
          profiles={profiles}
          scan={scan}
          hasDeal={!!deal}
          sample={sample}
          sets={sets}
          setId={set?.id ?? ""}
          running={runs.busy}
          onToggle={(id) =>
            setSelected((current) => {
              const next = new Set(current);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })
          }
          onClear={() => setSelected(new Set())}
          onRead={() => void readFiles()}
          onSample={setSample}
          onSet={setSetId}
        />
        <div className="an-main">
          {files.length > 0 && (
            <Composer
              status={status}
              model={model}
              language={language}
              picked={picked}
              prompt={prompt}
              busy={runs.busy}
              count={jobs.length}
              chosen={chosen.length}
              analyzable={analyzable}
              progress={{ done: finished, total: runs.items.length }}
              seconds={seconds}
              onModel={setModel}
              onLanguage={changeLanguage}
              onPick={(id) =>
                setPicked((current) => {
                  const next = new Set(current);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              onClearPicks={() => setPicked(new Set())}
              onPrompt={setPrompt}
              onRun={() =>
                runs.start(
                  jobs.map((text) => ({
                    prompt: text,
                    fileIds: chosen.map((f) => f.id),
                  })),
                )
              }
              onStop={runs.stop}
            />
          )}
          <Results
            items={runs.items}
            activeId={runs.activeId}
            busy={runs.busy}
            language={language}
            onActive={runs.setActiveId}
            onRefresh={runs.refresh}
          />
        </div>
      </div>
    </div>
  );
}
