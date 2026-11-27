import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Compass, FolderOpen, Link2, PackageCheck, Pencil, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { answersFromProject } from "./find-project";
import { Questions } from "./find-questions";
import { loadAnswers, saveAnswers, saveEntry, type Entry } from "./find-store";

const GROUPS = [...new Set(CRITERIA.map((c) => c.group))];
type Step = "start" | "projects" | number;

/** The questions asked when the visitor comes into the shop, one heading at a time, like the creation of a project.
 *  The answers are kept in the browser and shared with "Find a solution": nothing is typed twice. A project brings
 *  the answers its SKU Wizard and warehouse study already hold; a demo project is only these answers (nothing in Zoho). */
export function EntryDialog({
  open,
  onOpenChange,
  onDone,
  onNewProject,
  resume,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (entry: Entry, answers: Answers | null) => void;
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
  const [error, setError] = useState("");
  const applied = useRef("");

  useEffect(() => {
    if (!open) return;
    setStep("start");
    setMode("demo");
    setAnswers(loadAnswers());
    setTagged([]);
    setLines([]);
    setPicked("");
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

  /** The answers a project already holds are put in, marked as coming from it. */
  function takeProjectAnswers(tools: Record<string, any> | undefined) {
    const found = answersFromProject(tools);
    setAnswers((now) => ({ ...now, ...found.patch }));
    setTagged(Object.keys(found.patch));
    setLines(found.lines);
    setStep(0);
  }

  // The project chosen is loaded.
  useEffect(() => {
    if (!open || mode !== "project" || !picked || project?.id !== picked || applied.current === picked) return;
    applied.current = picked;
    takeProjectAnswers(project.tool_settings);
  }, [open, mode, picked, project]); // eslint-disable-line react-hooks/exhaustive-deps

  const asked = (group: string) => CRITERIA.some((c) => c.group === group && (!c.show || holds(c.show, answers)));
  const groups = useMemo(() => GROUPS.filter(asked), [answers]); // eslint-disable-line react-hooks/exhaustive-deps
  const index = typeof step === "number" ? Math.min(step, groups.length - 1) : -1;

  async function choose(id: string) {
    setError("");
    setMode("project");
    try {
      if (project?.id === id) {
        // Already the open project: nothing to load.
        applied.current = id;
        setPicked(id);
        takeProjectAnswers(project.tool_settings);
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
    onDone(entry, answers);
    onOpenChange(false);
  }

  function skip() {
    const entry: Entry = { mode: "skip" };
    saveEntry(entry);
    onDone(entry, null);
    onOpenChange(false);
  }

  const title =
    step === "start"
      ? "Welcome to the Solution Browser"
      : step === "projects"
        ? "Choose a project"
        : mode === "project" && project
          ? `Your operation — ${project.name}`
          : "Your operation — demo project";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="modal catalog-entry">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {step === "start"
              ? "A few questions about the operation help the shop show what suits it. You can change them at any time."
              : step === "projects"
                ? "Its SKU Wizard and warehouse study answer part of the questions: nothing is typed twice."
                : `${groups[index]} · step ${index + 1} of ${groups.length}`}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {step === "start" && (
            <div className="catalog-entry-choices">
              <button type="button" onClick={() => setStep("projects")}>
                <FolderOpen size={22} strokeWidth={1.5} />
                <span>
                  <strong>Use one of my projects</strong>
                  <small>Takes the products of the SKU Wizard and the building of the warehouse study, including a project linked to Zoho.</small>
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
              {working && picked === "" && mode === "project" && <p role="status" className="catalog-entry-wait">Opening the project…</p>}
              {projects.length ? (
                <ul className="catalog-entry-projects">
                  {projects.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => void choose(p.id)} disabled={working}>
                        <span>
                          <strong>{p.name}</strong>
                          {p.id === project?.id && <em>Open now</em>}
                        </span>
                        {p.zoho_link && (
                          <small>
                            <Link2 size={12} /> Zoho
                          </small>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="catalog-entry-wait">You have no project yet.</p>
              )}
              <p className="catalog-entry-more">
                <button type="button" className="catalog-link-button" onClick={onNewProject}>
                  Make a project from a Zoho deal
                </button>
              </p>
            </>
          )}

          {typeof step === "number" && (
            <>
              <div className="catalog-entry-progress" role="progressbar" aria-valuemin={1} aria-valuemax={groups.length} aria-valuenow={index + 1} aria-label="Progress of the questions">
                <span style={{ width: `${((index + 1) / groups.length) * 100}%` }} />
              </div>
              {index === 0 && mode === "project" && project && (
                <div className="catalog-sku-hint" role="status">
                  <PackageCheck size={20} strokeWidth={1.5} />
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
          {typeof step === "number" && (
            <>
              <Button variant="ghost" onClick={() => (index === 0 ? setStep("start") : setStep(index - 1))}>
                Back
              </Button>
              {index < groups.length - 1 ? (
                <>
                  <Button variant="outline" onClick={finish}>
                    Skip the rest
                  </Button>
                  <Button onClick={() => setStep(index + 1)}>Next</Button>
                </>
              ) : (
                <Button onClick={finish}>Show me the solutions</Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What the shop is shown for: the entry chosen and the answers in a line, with the way to change them. */
export function OperationBar({ entry, answers, onEdit }: { entry: Entry; answers: Answers | null; onEdit: () => void }) {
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
        <span>{summarize(answers).join(" · ")}</span>
      </p>
      <Link className="catalog-operation-link" to="/solution-browser/find">
        See what suits it <ArrowRight size={13} />
      </Link>
      <Button variant="outline" size="sm" onClick={onEdit}>
        <Pencil size={13} /> Change
      </Button>
    </div>
  );
}
