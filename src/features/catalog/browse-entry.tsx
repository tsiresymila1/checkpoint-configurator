import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Compass, FolderOpen, Link2, Package, Pencil, Play, Search, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useProject } from "@/features/projects/project-provider";
import { CRITERIA } from "./fit/criteria";
import { holds, startAnswers, type Answers } from "./fit/engine";
import { summarize } from "./fit/summary";
import { answersFromProject, projectLoads } from "./find-project";
import { Questions } from "./find-questions";
import { loadAnswers, loadEntry, saveAnswers, saveEntry, type Entry } from "./find-store";
import { formatInches } from "./units";

const GROUPS = [...new Set(CRITERIA.map((c) => c.group))];
type Step = "start" | "projects" | "skus" | "review" | number;
const STAGES = ["Project", "Products", "Operation", "Review"] as const;

const PACKING: Record<string, string> = { tote: "Tote", bag: "Bag", box: "Carton" };

/** The guided entry of the shop, one stage at a time like the creation of a project: the project (one of theirs, linked to
 *  Zoho or not, or a demo one), the products of its SKU Wizard to take, the questions about the operation (already filled
 *  with what the project knows) and a review. The answers are kept in the browser and shared with "Find a solution":
 *  nothing is typed twice. A demo project is only these answers (nothing in Zoho). */
export function EntryDialog({
  open,
  onOpenChange,
  onDone,
  onNewProject,
  resume,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (entry: Entry, answers: Answers | null, skuPick: string[] | null) => void;
  /** Make a project from a Zoho deal: the shop closes this dialog and opens the creation of a project. */
  onNewProject: () => void;
  /** A project just made: the questions go on with it. */
  resume: string | null;
}) {
  const { project, projects, select, busy: working } = useProject();
  const [step, setStep] = useState<Step>("start");
  const [mode, setMode] = useState<"project" | "demo">("demo");
  const [answers, setAnswers] = useState<Answers>(startAnswers);
  const [tagged, setTagged] = useState<string[]>([]);
  const [lines, setLines] = useState<string[]>([]);
  const [picked, setPicked] = useState("");
  const [skuPick, setSkuPick] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const applied = useRef("");
  const last = useMemo(() => (open ? loadEntry() : null), [open]);

  useEffect(() => {
    if (!open) return;
    setStep("start");
    setMode("demo");
    setAnswers(loadAnswers());
    setTagged([]);
    setLines([]);
    setPicked("");
    setSkuPick([]);
    setQuery("");
    setError("");
    applied.current = "";
  }, [open]);

  // Coming back from the creation of a project: it is the one chosen.
  useEffect(() => {
    if (open && resume && project?.id === resume) {
      setMode("project");
      setPicked(resume);
      setStep("projects");
    }
  }, [open, resume, project?.id]);

  const skus = useMemo(() => projectLoads(project?.tool_settings, project?.name), [project?.tool_settings, project?.name]);

  /** The answers a project already holds for the products chosen are put in, marked as coming from it. */
  function applyProject(tools: Record<string, any> | undefined, chosen: string[]) {
    const found = answersFromProject(tools, chosen);
    setAnswers((now) => ({ ...now, ...found.patch }));
    setTagged(Object.keys(found.patch));
    setLines(found.lines);
    setStep(0);
  }

  /** The project is open: its products are chosen first (all of them to start with), then the questions follow. */
  function takeProject(tools: Record<string, any> | undefined) {
    const all = projectLoads(tools).map((l) => l.id);
    setSkuPick(all);
    if (all.length) setStep("skus");
    else applyProject(tools, all);
  }

  // The project chosen is loaded.
  useEffect(() => {
    if (!open || mode !== "project" || !picked || project?.id !== picked || applied.current === picked) return;
    applied.current = picked;
    takeProject(project.tool_settings);
  }, [open, mode, picked, project]); // eslint-disable-line react-hooks/exhaustive-deps

  const asked = (group: string) => CRITERIA.some((c) => c.group === group && (!c.show || holds(c.show, answers)));
  const groups = useMemo(() => GROUPS.filter(asked), [answers]); // eslint-disable-line react-hooks/exhaustive-deps
  const index = typeof step === "number" ? Math.min(step, groups.length - 1) : -1;
  const stage = step === "start" || step === "projects" ? 0 : step === "skus" ? 1 : step === "review" ? 3 : 2;

  async function choose(id: string) {
    setError("");
    setMode("project");
    try {
      if (project?.id === id) {
        // Already the open project: nothing to load.
        applied.current = id;
        setPicked(id);
        takeProject(project.tool_settings);
        return;
      }
      await select(id);
      setPicked(id);
    } catch (e) {
      setError((e as Error).message || "This project could not be opened.");
    }
  }

  function finish() {
    saveAnswers(answers);
    const entry: Entry = mode === "project" && project ? { mode, project: project.name } : { mode: "demo" };
    saveEntry(entry);
    onDone(entry, answers, mode === "project" ? skuPick : null);
    onOpenChange(false);
  }

  function skip() {
    const entry: Entry = { mode: "skip" };
    saveEntry(entry);
    onDone(entry, null, null);
    onOpenChange(false);
  }

  /** Carry on with the operation of the last visit, as it was. */
  function resumeLast() {
    if (!last) return;
    onDone(last, last.mode === "skip" ? null : loadAnswers(), null);
    onOpenChange(false);
  }

  const shownProjects = projects.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));
  const chosenSkus = skus.filter((s) => skuPick.includes(s.id));
  const title =
    step === "start"
      ? "Welcome to the Solution Browser"
      : step === "projects"
        ? "Which project is this for?"
        : step === "skus"
          ? "Which products do you want to bring in?"
          : step === "review"
            ? "Ready to browse"
            : mode === "project" && project
              ? `Your operation — ${project.name}`
              : "Your operation — demo project";
  const description =
    step === "start"
      ? "A few questions about the operation help the shop show what suits it. You can change them at any time."
      : step === "projects"
        ? "Its SKU Wizard and warehouse study answer part of the questions: nothing is typed twice."
        : step === "skus"
          ? "Tick the products of the project’s SKU Wizard that this search is about. Their pallets, weights and heights fill the answers."
          : step === "review"
            ? "This is what the shop will use. Go back to change any of it."
            : `${groups[index]} · step ${index + 1} of ${groups.length}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="modal catalog-entry">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
          {step !== "start" && (
            <ol className="catalog-entry-stages" aria-label="Stages">
              {STAGES.map((name, i) => (
                <li key={name} className={i === stage ? "is-now" : i < stage ? "is-done" : ""} aria-current={i === stage ? "step" : undefined}>
                  <span>{i < stage ? <Check size={11} /> : i + 1}</span>
                  {name}
                </li>
              ))}
            </ol>
          )}
        </DialogHeader>
        <DialogBody>
          {step === "start" && (
            <div className="catalog-entry-choices">
              {last && last.mode !== "skip" && (
                <button type="button" className="is-primary" onClick={resumeLast}>
                  <Play size={22} strokeWidth={1.5} />
                  <span>
                    <strong>Continue with {last.mode === "project" && last.project ? `“${last.project}”` : "my demo project"}</strong>
                    <small>Keep the answers of the last visit: {summarize(loadAnswers()).slice(0, 3).join(" · ") || "nothing answered yet"}.</small>
                  </span>
                  <ArrowRight size={16} />
                </button>
              )}
              <button type="button" onClick={() => setStep("projects")}>
                <FolderOpen size={22} strokeWidth={1.5} />
                <span>
                  <strong>Use one of my projects</strong>
                  <small>Pick the project (linked to Zoho or not), then the SKU Wizard products and the building of the warehouse study to take.</small>
                </span>
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("demo");
                  setStep(0);
                }}
              >
                <Compass size={22} strokeWidth={1.5} />
                <span>
                  <strong>Start a demo project</strong>
                  <small>Answer the questions for an operation of your own or an example. It is not linked to Zoho and creates nothing.</small>
                </span>
                <ArrowRight size={16} />
              </button>
              <button type="button" onClick={skip}>
                <Store size={22} strokeWidth={1.5} />
                <span>
                  <strong>Just browse the catalog</strong>
                  <small>Skip the questions. You can answer them later from the bar above the products.</small>
                </span>
                <ArrowRight size={16} />
              </button>
            </div>
          )}

          {step === "projects" && (
            <>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              {projects.length > 6 && (
                <label className="catalog-entry-search">
                  <Search size={14} />
                  <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your projects" aria-label="Search your projects" />
                </label>
              )}
              {working && mode === "project" && <p role="status" className="catalog-entry-wait">Opening the project…</p>}
              {shownProjects.length ? (
                <ul className="catalog-entry-projects">
                  {shownProjects.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => void choose(p.id)} disabled={working}>
                        <span>
                          <strong>{p.name}</strong>
                          {p.id === project?.id && <em>Open now</em>}
                        </span>
                        <small>
                          {p.zoho_link ? (
                            <>
                              <Link2 size={12} /> Zoho
                            </>
                          ) : (
                            "Not linked to Zoho"
                          )}
                          <ArrowRight size={14} />
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="catalog-entry-wait">{projects.length ? "No project matches." : "You have no project yet."}</p>
              )}
              <p className="catalog-entry-more">
                <button type="button" className="catalog-link-button" onClick={onNewProject}>
                  Make a project from a Zoho deal
                </button>
              </p>
            </>
          )}

          {step === "skus" && (
            <>
              <div className="catalog-entry-skus-head">
                <span>
                  <b>{skuPick.length}</b> of {skus.length} products chosen
                </span>
                <span>
                  <button type="button" className="catalog-link-button" onClick={() => setSkuPick(skus.map((s) => s.id))}>
                    All
                  </button>
                  <button type="button" className="catalog-link-button" onClick={() => setSkuPick([])}>
                    None
                  </button>
                </span>
              </div>
              <ul className="catalog-entry-skus">
                {skus.map((s) => {
                  const on = skuPick.includes(s.id);
                  return (
                    <li key={s.id}>
                      <label className={on ? "is-on" : ""}>
                        <Checkbox checked={on} onCheckedChange={(v) => setSkuPick(v === true ? [...skuPick, s.id] : skuPick.filter((id) => id !== s.id))} />
                        <Package size={18} strokeWidth={1.5} />
                        <span>
                          <strong>{s.name}</strong>
                          <small>{s.sku || "No SKU code"}</small>
                        </span>
                        <dl>
                          <div>
                            <dt>Packed as</dt>
                            <dd>{PACKING[s.packaging] ?? "Carton"}</dd>
                          </div>
                          <div>
                            <dt>Pallet</dt>
                            <dd>{Math.round(s.weight / 0.45359237).toLocaleString("en-CA")} lb</dd>
                          </div>
                          <div>
                            <dt>Height</dt>
                            <dd>{formatInches(s.height / 1000)}</dd>
                          </div>
                        </dl>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {skuPick.length === 0 && <p className="catalog-entry-warn">Nothing chosen: the questions will start empty. You can still answer them yourself.</p>}
            </>
          )}

          {typeof step === "number" && (
            <>
              <div className="catalog-entry-progress" role="progressbar" aria-valuemin={1} aria-valuemax={groups.length} aria-valuenow={index + 1} aria-label="Progress of the questions">
                <span style={{ width: `${((index + 1) / groups.length) * 100}%` }} />
              </div>
              {index === 0 && mode === "project" && project && (
                <div className="catalog-sku-hint" role="status">
                  <Package size={20} strokeWidth={1.5} />
                  <p>
                    <strong>From the project “{project.name}”</strong>
                    {lines.length ? (
                      lines.map((l) => <span key={l}>{l}</span>)
                    ) : (
                      <span>No product in its SKU Wizard and no warehouse study yet: answer the questions, or fill those tools first.</span>
                    )}
                  </p>
                </div>
              )}
              <Questions answers={answers} onChange={(patch) => { setAnswers((now) => ({ ...now, ...patch })); setTagged((now) => now.filter((id) => !(id in patch))); }} tagged={tagged} only={groups[index]} />
            </>
          )}

          {step === "review" && (
            <dl className="catalog-entry-review">
              <div>
                <dt>Project</dt>
                <dd>{mode === "project" && project ? project.name : "Demo project (not linked to Zoho)"}</dd>
              </div>
              {mode === "project" && skus.length > 0 && (
                <div>
                  <dt>Products brought in</dt>
                  <dd>{chosenSkus.length ? chosenSkus.map((s) => s.name).join(", ") : "None"}</dd>
                </div>
              )}
              <div>
                <dt>Operation</dt>
                <dd>{summarize(answers).join(" · ") || "Nothing answered yet"}</dd>
              </div>
            </dl>
          )}
        </DialogBody>
        <DialogFooter>
          {step === "start" && (
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Not now
            </Button>
          )}
          {step === "projects" && (
            <Button variant="ghost" onClick={() => setStep("start")}>
              Back
            </Button>
          )}
          {step === "skus" && (
            <>
              <Button variant="ghost" onClick={() => setStep("projects")}>
                Back
              </Button>
              <Button onClick={() => applyProject(project?.tool_settings, skuPick)}>Continue</Button>
            </>
          )}
          {typeof step === "number" && (
            <>
              <Button
                variant="ghost"
                onClick={() => (index === 0 ? setStep(mode === "project" && skus.length ? "skus" : mode === "project" ? "projects" : "start") : setStep(index - 1))}
              >
                Back
              </Button>
              {index < groups.length - 1 ? (
                <>
                  <Button variant="outline" onClick={() => setStep("review")}>
                    Skip the rest
                  </Button>
                  <Button onClick={() => setStep(index + 1)}>Next</Button>
                </>
              ) : (
                <Button onClick={() => setStep("review")}>Review</Button>
              )}
            </>
          )}
          {step === "review" && (
            <>
              <Button variant="ghost" onClick={() => setStep(Math.max(0, groups.length - 1))}>
                Back
              </Button>
              <Button onClick={finish}>Show me the solutions</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What the shop is shown for: the project, the products brought in and the answers in a line, with the way to change them. */
export function OperationBar({
  entry,
  answers,
  onEdit,
  skuNames = [],
}: {
  entry: Entry;
  answers: Answers | null;
  onEdit: () => void;
  skuNames?: string[];
}) {
  if (entry.mode === "skip" || !answers)
    return (
      <div className="catalog-operation is-empty" role="status">
        <Compass size={18} strokeWidth={1.5} />
        <p>Tell us about the operation and the shop will show the solutions that suit it.</p>
        <Button size="sm" onClick={onEdit}>
          Answer the questions
        </Button>
      </div>
    );
  return (
    <div className="catalog-operation" role="status">
      <Compass size={18} strokeWidth={1.5} />
      <p>
        <strong>{entry.mode === "project" && entry.project ? `Project “${entry.project}”` : "Demo project"}</strong>
        {skuNames.length > 0 && (
          <span className="catalog-operation-skus">
            <Package size={12} /> {skuNames.length} product{skuNames.length > 1 ? "s" : ""}: {skuNames.slice(0, 4).join(", ")}
            {skuNames.length > 4 ? ` +${skuNames.length - 4}` : ""}
          </span>
        )}
        <span>{summarize(answers).join(" · ")}</span>
      </p>
      <Button variant="outline" size="sm" onClick={onEdit}>
        <Pencil size={13} /> Project, products &amp; answers
      </Button>
    </div>
  );
}
