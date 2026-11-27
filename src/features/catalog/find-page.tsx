import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router";
import { PackageCheck, RotateCcw } from "lucide-react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { useProject } from "@/features/projects/project-provider";
import { CRITERIA } from "./fit/criteria";
import { evaluate, LAYERS, startAnswers, type Answers, type Fit, type Template } from "./fit/engine";
import { ANSWERS_STORE, PRESETS, presetAnswers } from "./fit/presets";
import { answersFromProject } from "./find-project";
import { Questions } from "./find-questions";
import { Kpis, Ranking, Recommended, type TemplateMeta } from "./find-results";

type Row = { id: string; slug: string; name: string; blurb: string; eyebrow: string; cover: string; status: "draft" | "published"; fit: Fit };
const STORE = ANSWERS_STORE;

/** The answers of the last visit, when they are still valid (every question known, nothing else). */
function remembered(): Answers {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "null");
    if (saved && typeof saved === "object") {
      const known = Object.fromEntries(CRITERIA.filter((c) => c.id in saved && typeof saved[c.id] === typeof c.def).map((c) => [c.id, saved[c.id]]));
      return { ...startAnswers(), ...known };
    }
  } catch {
    /* no storage: start from the defaults */
  }
  return startAnswers();
}

const usable = (r: Row) =>
  !!r.fit && r.fit.layer in LAYERS && Array.isArray(r.fit.gates) && Array.isArray(r.fit.rules) && typeof r.fit.rate === "number";

/** Find a solution: the visitor describes the operation, the templates that suit it come first, the best one on top. */
export default function FindPage() {
  const { manager } = useOutletContext<{ manager: boolean }>();
  const { project } = useProject();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState<Answers>(remembered);
  const [tab, setTab] = useState<"recommended" | "ranking" | "logic">("recommended");
  const [withDrafts, setWithDrafts] = useState(false);
  const [tagged, setTagged] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    api<Row[]>("/catalog/fit/templates?drafts=true")
      .then((list) => live && setRows(list.filter(usable)))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(answers));
    } catch {
      /* the answers are just not remembered */
    }
  }, [answers]);

  const published = useMemo(() => (rows ?? []).filter((r) => r.status === "published"), [rows]);
  const drafts = useMemo(() => (rows ?? []).filter((r) => r.status === "draft"), [rows]);
  // Managers can try the search on the drafts (the starter templates are drafts until someone reviews them).
  const shown = manager && withDrafts ? rows ?? [] : published;
  const templates: Template[] = useMemo(() => shown.map((r) => ({ id: r.id, name: r.name, blurb: r.blurb, fit: r.fit })), [shown]);
  const metas = useMemo(() => Object.fromEntries(shown.map((r) => [r.id, { slug: r.slug, cover: r.cover, status: r.status } satisfies TemplateMeta])), [shown]);
  const draftIds = useMemo(() => new Set(shown.filter((r) => r.status === "draft").map((r) => r.id)), [shown]);
  const result = useMemo(() => evaluate(answers, templates), [answers, templates]);

  const change = useCallback((patch: Answers) => {
    setAnswers((now) => ({ ...now, ...patch }));
    setTagged((now) => now.filter((id) => !(id in patch)));
  }, []);
  const fromProject = useMemo(() => answersFromProject(project?.tool_settings), [project?.tool_settings]);
  const hasProjectData = project && fromProject.lines.length > 0;
  const applied = hasProjectData && Object.keys(fromProject.patch).every((k) => answers[k] === fromProject.patch[k]);

  if (error)
    return (
      <div className="catalog-empty" role="alert">
        <p>{error}</p>
      </div>
    );
  if (!rows) return <p className="catalog-empty" role="status">Reading the templates…</p>;

  return (
    <div className="catalog-find">
      <aside className="catalog-find-aside" aria-label="Your operation">
        <div className="catalog-find-presets">
          <span>Load an example</span>
          <div>
            {PRESETS.map((p) => (
              <button key={p.id} type="button" onClick={() => { setAnswers(presetAnswers(p.answers)); setTagged([]); }}>
                {p.label}
              </button>
            ))}
            <button type="button" className="is-reset" onClick={() => { setAnswers(startAnswers()); setTagged([]); }} title="Back to the starting answers">
              <RotateCcw size={12} /> Reset
            </button>
          </div>
        </div>
        {hasProjectData && (
          <div className="catalog-sku-hint" role="status">
            <PackageCheck size={20} strokeWidth={1.5} />
            <p>
              <strong>From the project “{project!.name}”</strong>
              {fromProject.lines.map((l) => (
                <span key={l}>{l}</span>
              ))}
            </p>
            {applied ? (
              <small>Applied</small>
            ) : (
              <Button
                size="sm"
                onClick={() => {
                  setAnswers((now) => ({ ...now, ...fromProject.patch }));
                  setTagged(Object.keys(fromProject.patch));
                }}
              >
                Use these
              </Button>
            )}
          </div>
        )}
        <Questions answers={answers} onChange={change} tagged={tagged} />
      </aside>

      <section className="catalog-find-main" aria-label="Recommended templates">
        <p className="catalog-find-disclaimer" role="note">
          First-pass screening: the scores come from planning rules and the sizing is indicative. An engineer validates the solution before any quote.
        </p>
        {manager && drafts.length > 0 && (
          <label className="catalog-find-drafts">
            <input type="checkbox" checked={withDrafts} onChange={(e) => setWithDrafts(e.target.checked)} />
            <span>
              Include the {drafts.length} draft {drafts.length === 1 ? "template" : "templates"} (only managers see them)
            </span>
          </label>
        )}
        {!shown.length ? (
          <div className="catalog-empty">
            <h2>{rows.length ? "No template is published yet" : "No template yet"}</h2>
            <p>
              {manager ? (
                <>
                  Open the <Link to="/solution-browser/manage">Catalog</Link>, load the <b>Starter templates</b>, review them and publish.
                </>
              ) : (
                "The solutions are being prepared."
              )}
            </p>
          </div>
        ) : (
          <>
            <Kpis result={result} answers={answers} />
            <div className="catalog-find-tabs" role="tablist">
              {(
                [
                  ["recommended", "Recommended"],
                  ["ranking", "All templates"],
                  ["logic", "How it works"],
                ] as const
              ).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </div>
            {tab === "recommended" && <Recommended result={result} metas={metas} drafts={draftIds} />}
            {tab === "ranking" && <Ranking result={result} metas={metas} drafts={draftIds} />}
            {tab === "logic" && (
              <div className="catalog-find-logic">
                <p>
                  <b>1. Layers.</b> The unit loads you tick switch on the layers: pallet storage, case / tote picking, each picking.
                </p>
                <p>
                  <b>2. Filter.</b> A template is left out when one of its gates is true (for example “clear height under 8 m”), or when it is above your
                  automation ceiling or CAPEX tier.
                </p>
                <p>
                  <b>3. Score.</b> The others start at 40, gain or lose the points of every rule that is true, and are kept between 0 and 100. A concept takes
                  the best template of each layer.
                </p>
                <ul>
                  <li><b>75 or more</b> — strong fit</li>
                  <li><b>60 – 74</b> — good fit</li>
                  <li><b>45 – 59</b> — possible, needs a study</li>
                  <li><b>under 45</b> — weak</li>
                </ul>
                <p>The rules of each template are written by the managers of the catalog and can be changed.</p>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
