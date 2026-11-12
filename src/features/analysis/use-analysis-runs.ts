import { useCallback, useEffect, useRef, useState } from "react";
import type { AnalysisResult } from "./analysis-model";
import { recentRuns, runAnalysis } from "./analysis-client";

export type RunItem = {
  id: string;
  prompt: string;
  fileIds: string[];
  state: "queued" | "running" | "done" | "error";
  result?: AnalysisResult;
  error?: string;
};

export type Job = { prompt: string; fileIds: string[] };

let counter = 0;
const nextId = () => `run-${Date.now()}-${++counter}`;

/**
 * The analyses of a screen: one tab each. Several can be started at once; they run one after the
 * other (a CLI connection takes one run at a time) and a finished one is kept by the server, so the
 * same request is answered from its cache until it is refreshed. The latest analyses of the project
 * come back when the screen opens.
 */
export function useAnalysisRuns(projectId: string, model: string) {
  const [items, setItems] = useState<RunItem[]>([]),
    [activeId, setActiveId] = useState(""),
    [busy, setBusy] = useState(false);
  const stopping = useRef(false),
    alive = useRef(true),
    started = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopping.current = true;
    };
  }, []);

  useEffect(() => {
    started.current = false;
    setItems([]);
    setActiveId("");
    let live = true;
    void recentRuns(projectId)
      .then((runs) => {
        // Not when the user already started something while the history was loading.
        if (!live || started.current || !runs.length) return;
        const restored = runs.map<RunItem>((result) => ({
          id: result.id ?? nextId(),
          prompt: result.prompt ?? "",
          fileIds: result.fileIds ?? [],
          state: "done",
          result,
        }));
        setItems(restored);
        setActiveId(restored[0].id);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [projectId]);

  const patch = useCallback((id: string, change: Partial<RunItem>) => {
    if (!alive.current) return;
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...change } : item)),
    );
  }, []);

  const execute = useCallback(
    async (queue: RunItem[], refresh: boolean) => {
      stopping.current = false;
      setBusy(true);
      for (const item of queue) {
        if (stopping.current || !alive.current) {
          patch(item.id, { state: "error", error: "Stopped before it ran." });
          continue;
        }
        patch(item.id, { state: "running", error: undefined });
        try {
          const result = await runAnalysis(
            projectId,
            item.prompt,
            item.fileIds,
            model,
            refresh,
          );
          patch(item.id, { state: "done", result });
        } catch (e) {
          patch(item.id, { state: "error", error: (e as Error).message });
        }
      }
      if (alive.current) setBusy(false);
    },
    [projectId, model, patch],
  );

  /** Replaces the tabs with these requests and runs them in order. */
  const start = useCallback(
    (jobs: Job[]) => {
      if (!jobs.length || busy) return;
      started.current = true;
      const queue = jobs.map<RunItem>((job) => ({
        id: nextId(),
        prompt: job.prompt,
        fileIds: job.fileIds,
        state: "queued",
      }));
      setItems(queue);
      setActiveId(queue[0].id);
      void execute(queue, false);
    },
    [busy, execute],
  );

  /** Runs again, ignoring the cache: one tab, or every tab. */
  const refresh = useCallback(
    (id?: string) => {
      if (busy) return;
      const queue = items
        .filter((item) => (id ? item.id === id : true))
        .map((item) => ({ ...item, state: "queued" as const }));
      if (!queue.length) return;
      setItems((current) =>
        current.map((item) =>
          queue.some((q) => q.id === item.id)
            ? { ...item, state: "queued" }
            : item,
        ),
      );
      void execute(queue, true);
    },
    [busy, items, execute],
  );

  const stop = useCallback(() => {
    stopping.current = true;
  }, []);

  return { items, activeId, setActiveId, busy, start, refresh, stop };
}
