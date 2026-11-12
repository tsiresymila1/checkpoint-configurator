import { Clock3, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportView } from "./report-view";
import { tabLabel, type PresetLanguage } from "./analysis-presets";
import type { RunItem } from "./use-analysis-runs";

/** "just now", "5 min ago", "3 h ago", "2 d ago". */
export function age(seconds: number | undefined, now = Date.now()): string {
  if (!seconds) return "";
  const minutes = Math.round((now - seconds * 1000) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

function Status({ state }: { state: RunItem["state"] }) {
  if (state === "running") return <Loader2 className="an-spin" aria-hidden />;
  if (state === "queued") return <Clock3 aria-hidden />;
  if (state === "error") return <TriangleAlert aria-hidden />;
  return null;
}

/** One tab per analysis; the answer of the open tab is laid out as a grid of cards. */
export function Results({
  items,
  activeId,
  busy,
  language,
  onActive,
  onRefresh,
}: {
  items: RunItem[];
  activeId: string;
  busy: boolean;
  language: PresetLanguage;
  onActive: (id: string) => void;
  onRefresh: (id?: string) => void;
}) {
  if (!items.length)
    return (
      <section className="an-results an-placeholder">
        <p>
          Your analyses appear here. Pick one or several requests, then Analyze:
          each gets its own tab.
        </p>
      </section>
    );
  const active = items.find((i) => i.id === activeId) ?? items[0],
    { result } = active,
    cached = !!result?.cached;
  const meta = result && (
    <ul className="an-facts">
      <li>
        <b>Files</b>
        {result.files.join(", ")}
      </li>
      {result.usage && (
        <li>
          <b>Queries</b>
          {result.usage.queries}
        </li>
      )}
      {result.model && (
        <li>
          <b>Model</b>
          {result.model}
        </li>
      )}
      <li>
        <b>Answer</b>
        {cached
          ? `Saved ${age(result.createdAt)}, no new run`
          : age(result.createdAt) || "just now"}
      </li>
    </ul>
  );
  return (
    <section className="an-results" aria-label="Results">
      <div className="an-tabs" role="tablist" aria-label="Analyses">
        {items.map((item) => (
          <button
            key={item.id}
            id={`tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={item.id === active.id}
            aria-controls={`panel-${item.id}`}
            data-state={item.state}
            onClick={() => onActive(item.id)}
          >
            <Status state={item.state} />
            <span>{tabLabel(item.prompt, language)}</span>
          </button>
        ))}
        {items.length > 1 && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="an-refresh-all"
            aria-label="Refresh all analyses"
            title="Run every analysis again, ignoring the saved answers"
            disabled={busy}
            onClick={() => onRefresh()}
          >
            <RefreshCw />
          </Button>
        )}
      </div>
      <div
        id={`panel-${active.id}`}
        role="tabpanel"
        aria-labelledby={`tab-${active.id}`}
        className="an-panel"
      >
        {result ? (
          <ReportView
            result={result}
            meta={meta}
            actions={
              <Button
                variant="outline"
                size="icon-sm"
                disabled={busy}
                aria-label="Refresh"
                title={
                  cached
                    ? `Saved ${age(result.createdAt)}. Run it again`
                    : "Run it again"
                }
                onClick={() => onRefresh(active.id)}
              >
                {active.state === "running" ? (
                  <Loader2 className="an-spin" />
                ) : (
                  <RefreshCw />
                )}
              </Button>
            }
          />
        ) : active.state === "error" ? (
          <div className="an-failed" role="alert">
            <TriangleAlert aria-hidden />
            <div>
              <b>{tabLabel(active.prompt, language)}</b>
              <p>{active.error}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onRefresh(active.id)}
            >
              <RefreshCw /> Try again
            </Button>
          </div>
        ) : (
          <p className="an-waiting" role="status">
            {active.state === "running" ? (
              <>
                <Loader2 className="an-spin" aria-hidden /> Analyzing...
              </>
            ) : (
              <>
                <Clock3 aria-hidden /> Waiting for the earlier analyses.
              </>
            )}
          </p>
        )}
      </div>
    </section>
  );
}
