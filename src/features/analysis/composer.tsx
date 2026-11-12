import { useEffect, useRef } from "react";
import { ArrowUp, Check, Loader2, Sparkles, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UsageLimits } from "@/features/chat/usage-limits";
import { MAX_FILES, type AnalysisStatus } from "./analysis-client";
import { PRESETS, type PresetLanguage } from "./analysis-presets";

/** What to ask: ready-made requests (as many as wanted, run one after the other) and an own request. */
export function Composer({
  status,
  model,
  language,
  picked,
  prompt,
  busy,
  count,
  chosen,
  analyzable,
  progress,
  seconds,
  onModel,
  onLanguage,
  onPick,
  onClearPicks,
  onPrompt,
  onRun,
  onStop,
}: {
  status: AnalysisStatus | null;
  model: string;
  language: PresetLanguage;
  picked: Set<string>;
  prompt: string;
  busy: boolean;
  /** How many analyses Analyze would start. */
  count: number;
  chosen: number;
  analyzable: number;
  progress: { done: number; total: number };
  seconds: number;
  onModel: (value: string) => void;
  onLanguage: (value: PresetLanguage) => void;
  onPick: (id: string) => void;
  onClearPicks: () => void;
  onPrompt: (value: string) => void;
  onRun: () => void;
  onStop: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const current = status?.models.find((m) => m.value === model),
    connections = [
      ...new Map(
        (status?.models ?? []).map((m) => [m.connection_id, m]),
      ).values(),
    ],
    siblings = (status?.models ?? []).filter(
      (m) => m.connection_id === current?.connection_id,
    );
  const tooMany = chosen > MAX_FILES,
    ready = count > 0 && chosen > 0 && !tooMany && !busy && !!model;

  // The field grows with its text, up to a few lines.
  useEffect(() => {
    const field = input.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, 120)}px`;
  }, [prompt, status]);

  if (!status?.enabled)
    return (
      <section className="an-ask">
        <p className="an-hint">
          {status
            ? "AI analysis is not enabled on this server."
            : "Checking analysis availability..."}
        </p>
      </section>
    );

  return (
    <section className="an-ask" aria-label="Analyses">
      <div
        className="an-presets"
        role="group"
        aria-label="Ready-made requests: pick one or several"
      >
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="an-preset"
            data-on={picked.has(preset.id)}
            aria-pressed={picked.has(preset.id)}
            disabled={busy}
            title={preset.prompt[language]}
            onClick={() => onPick(preset.id)}
          >
            {picked.has(preset.id) && <Check aria-hidden="true" />}
            {preset.label[language]}
          </button>
        ))}
        {picked.size > 0 && (
          <button
            type="button"
            className="an-preset-clear"
            disabled={busy}
            aria-label="Clear the picked requests"
            title="Clear the picked requests"
            onClick={onClearPicks}
          >
            <X aria-hidden="true" />
          </button>
        )}
        <span
          className="an-lang"
          role="group"
          aria-label="Language of the requests and the reports"
        >
          {(["fr", "en"] as const).map((value) => (
            <button
              key={value}
              type="button"
              data-on={language === value}
              aria-pressed={language === value}
              disabled={busy}
              onClick={() => onLanguage(value)}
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
          if (ready) onRun();
        }}
      >
        <Sparkles aria-hidden="true" />
        <textarea
          ref={input}
          rows={1}
          aria-label="Your own request"
          placeholder={
            language === "fr"
              ? picked.size
                ? "Ajouter une demande personnalisée (facultatif)"
                : "Choisis des demandes ci-dessus ou écris la tienne"
              : picked.size
                ? "Add your own request (optional)"
                : "Pick requests above or write your own"
          }
          value={prompt}
          maxLength={1000}
          disabled={busy}
          onChange={(e) => onPrompt(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter adds a line.
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              if (ready) onRun();
            }
          }}
        />
        {connections.length > 1 && (
          <select
            aria-label="Model connection"
            value={current?.connection_id ?? ""}
            disabled={busy}
            onChange={(e) => {
              const next = status.models.filter(
                (m) => m.connection_id === e.target.value,
              );
              onModel((next.find((m) => m.default) ?? next[0])?.value ?? "");
            }}
          >
            {connections.map((m) => (
              <option key={m.connection_id} value={m.connection_id}>
                {m.connection_name}
              </option>
            ))}
          </select>
        )}
        {current?.kind.startsWith("cli_") && (
          <UsageLimits connectionId={current.connection_id} variant="menu" />
        )}
        {siblings.length > 1 && (
          <select
            aria-label="Model"
            value={model}
            disabled={busy}
            onChange={(e) => onModel(e.target.value)}
          >
            {siblings.map((m) => (
              <option key={m.value} value={m.value}>
                {m.model_name}
              </option>
            ))}
          </select>
        )}
        {busy ? (
          <Button type="button" className="an-run" onClick={onStop}>
            <Square fill="currentColor" />
            Stop
          </Button>
        ) : (
          <Button type="submit" className="an-run" disabled={!ready}>
            <ArrowUp />
            {count > 1 ? `Analyze ${count}` : "Analyze"}
          </Button>
        )}
      </form>
      {tooMany && !busy && (
        <p className="an-hint" role="alert">
          {`Max ${MAX_FILES} files: unselect ${chosen - MAX_FILES}.`}
        </p>
      )}
      {!busy && !chosen && (
        <p className="an-hint">
          {analyzable
            ? "Select a file to analyze."
            : "No CSV, Excel or PDF file to analyze."}
        </p>
      )}
      {busy && (
        <p
          className="an-running"
          role="status"
          aria-live="polite"
          title="Each analysis can take a few minutes; the finished ones are kept"
        >
          <Loader2 className="an-spin" aria-hidden="true" />
          {`${Math.min(progress.done + 1, progress.total)} of ${progress.total} · ${seconds}s`}
        </p>
      )}
    </section>
  );
}
