import { useMemo, useState } from "react";
import { Plus, Target, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { defaults } from "./fit/criteria";
import { describe, fieldInfo, FIELDS, fromGroup, newAtom, OP_LABEL, OPS, toGroup, type Atom, type Group } from "./fit/conditions";
import { derive, fitWord, LEVEL_NAME, score, type Answers, type Cond, type Fit, type Gate, type Layer, type Op, type Rule } from "./fit/engine";
import { ANSWERS_STORE, PRESETS, presetAnswers } from "./fit/presets";

const LAYER_OPTIONS: { value: Layer; label: string; unit: string }[] = [
  { value: "pallet", label: "Pallet storage", unit: "pallet moves per hour" },
  { value: "case", label: "Case / tote picking", unit: "order lines per hour" },
  { value: "each", label: "Each picking", unit: "order lines per hour" },
];
const blankFit = (): Fit => ({ layer: "pallet", level: 0, rate: 20, resource: "", density: 0.3, max_height: 10, gates: [], rules: [] });

/** One test: a question, how to compare it, and what with. */
function AtomRow({ atom, onChange, onRemove, canRemove }: { atom: Atom; onChange: (a: Atom) => void; onRemove: () => void; canRemove: boolean }) {
  const info = fieldInfo(atom.field);
  const groups = [...new Set(FIELDS.map((f) => f.group))];
  const switchField = (field: string) => onChange(newAtom(field));
  const numeric = info.type === "num" || (info.type === "select" && typeof info.options![0][0] === "number");
  return (
    <div className="catalog-atom">
      <select aria-label="Question" value={atom.field} onChange={(e) => switchField(e.target.value)}>
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {FIELDS.filter((f) => f.group === g).map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {info.type === "toggle" ? (
        <select aria-label="Answer" value={atom.test} onChange={(e) => onChange({ ...atom, test: e.target.value as "yes" | "no" })}>
          <option value="yes">is yes</option>
          <option value="no">is no</option>
        </select>
      ) : (
        <>
          <select aria-label="Compare" value={atom.op} onChange={(e) => onChange({ ...atom, op: e.target.value as Op })}>
            {(numeric ? OPS : (["==", "!="] as Op[])).map((op) => (
              <option key={op} value={op}>
                {OP_LABEL[op]}
              </option>
            ))}
          </select>
          {atom.other !== undefined ? (
            <span className="catalog-atom-other">
              <select aria-label="Other question" value={atom.other} onChange={(e) => onChange({ ...atom, other: e.target.value })}>
                {FIELDS.filter((f) => f.type === "num").map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
              <span>×</span>
              <input aria-label="Factor" type="number" step="any" value={atom.times ?? 1} onChange={(e) => onChange({ ...atom, times: parseFloat(e.target.value) || 1 })} />
              <button type="button" className="catalog-link-button" onClick={() => onChange({ ...newAtom(atom.field), op: atom.op })}>
                use a value
              </button>
            </span>
          ) : info.type === "select" ? (
            <select
              aria-label="Value"
              value={String(atom.value)}
              onChange={(e) => onChange({ ...atom, value: typeof info.options![0][0] === "number" ? Number(e.target.value) : e.target.value })}
            >
              {info.options!.map(([value, label]) => (
                <option key={String(value)} value={String(value)}>
                  {label}
                </option>
              ))}
            </select>
          ) : (
            <span className="catalog-atom-value">
              <input aria-label="Value" type="number" step="any" value={Number(atom.value)} onChange={(e) => onChange({ ...atom, value: parseFloat(e.target.value) || 0 })} />
              {info.unit && <small>{info.unit}</small>}
              <button type="button" className="catalog-link-button" onClick={() => onChange({ ...atom, other: "pSkus", times: 1 })}>
                compare with another answer
              </button>
            </span>
          )}
        </>
      )}
      <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove this test" disabled={!canRemove} onClick={onRemove}>
        <Trash2 size={13} />
      </Button>
    </div>
  );
}

/** A condition as tests joined by "all of" / "any of". A deeper one is shown as code. */
function ConditionEditor({ cond, onChange }: { cond: Cond; onChange: (c: Cond) => void }) {
  const group = toGroup(cond);
  const [raw, setRaw] = useState(() => JSON.stringify(cond, null, 1));
  const [problem, setProblem] = useState("");
  if (!group)
    return (
      <div className="catalog-cond-raw">
        <textarea
          aria-label="Condition as code"
          rows={6}
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            try {
              onChange(JSON.parse(e.target.value));
              setProblem("");
            } catch {
              setProblem("This is not valid JSON yet: the last valid condition is kept.");
            }
          }}
        />
        {problem && <small className="form-error">{problem}</small>}
      </div>
    );
  const set = (next: Group) => onChange(fromGroup(next));
  return (
    <div className="catalog-cond">
      {group.atoms.length > 1 && (
        <label className="catalog-cond-mode">
          True when
          <select aria-label="Match" value={group.mode} onChange={(e) => set({ ...group, mode: e.target.value as "all" | "any" })}>
            <option value="all">all of these</option>
            <option value="any">any of these</option>
          </select>
        </label>
      )}
      {group.atoms.map((atom, i) => (
        <AtomRow
          key={i}
          atom={atom}
          canRemove={group.atoms.length > 1}
          onChange={(a) => set({ ...group, atoms: group.atoms.map((x, k) => (k === i ? a : x)) })}
          onRemove={() => set({ ...group, atoms: group.atoms.filter((_, k) => k !== i) })}
        />
      ))}
      <Button type="button" variant="ghost" size="xs" onClick={() => set({ ...group, atoms: [...group.atoms, newAtom()] })}>
        <Plus size={12} /> Add a test
      </Button>
    </div>
  );
}

type Item = Gate | Rule;
function RuleList<T extends Item>({
  kind,
  items,
  onChange,
  make,
  empty,
}: {
  kind: "gate" | "rule";
  items: T[];
  onChange: (next: T[]) => void;
  make: () => T;
  empty: string;
}) {
  const [open, setOpen] = useState<Set<number>>(new Set());
  const set = (i: number, patch: Partial<T>) => onChange(items.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const toggle = (i: number, value: boolean) =>
    setOpen((now) => {
      const next = new Set(now);
      if (value) next.add(i);
      else next.delete(i);
      return next;
    });
  return (
    <div className="catalog-rules">
      {items.length === 0 && <p className="catalog-empty-row">{empty}</p>}
      {items.map((item, i) => {
        const points = "points" in item ? (item as Rule).points : null;
        return (
          <details key={i} className="catalog-rule" open={open.has(i)} onToggle={(e) => toggle(i, (e.currentTarget as HTMLDetailsElement).open)}>
            <summary>
              {points !== null ? (
                <b className={`catalog-rule-points ${points > 0 ? "is-plus" : points < 0 ? "is-minus" : ""}`}>
                  {points > 0 ? "+" : ""}
                  {points}
                </b>
              ) : (
                <b className="catalog-rule-points is-gate">✕</b>
              )}
              <span className="catalog-rule-text">
                <strong>{item.label || <em>Untitled</em>}</strong>
                <small>{describe(item.when)}</small>
              </span>
            </summary>
            <div className="catalog-rule-body">
              <ConditionEditor cond={item.when} onChange={(when) => set(i, { when } as Partial<T>)} />
              <div className="catalog-form-grid is-two">
                <label className="catalog-field">
                  <span>{kind === "gate" ? "Reason shown (why it is left out)" : "Label"}</span>
                  <input maxLength={120} value={item.label} onChange={(e) => set(i, { label: e.target.value } as Partial<T>)} />
                </label>
                <label className="catalog-field">
                  <span>{kind === "gate" ? "Explanation" : "Why it matters"}</span>
                  <input maxLength={200} value={item.why} onChange={(e) => set(i, { why: e.target.value } as Partial<T>)} />
                </label>
                {points !== null && (
                  <label className="catalog-field">
                    <span>Points (−100 to 100)</span>
                    <input type="number" min={-100} max={100} step={1} value={points} onChange={(e) => set(i, { points: Math.max(-100, Math.min(100, Math.round(parseFloat(e.target.value) || 0))) } as unknown as Partial<T>)} />
                  </label>
                )}
              </div>
              <div className="catalog-rule-foot">
                <Button type="button" variant="ghost" size="sm" onClick={() => onChange(items.filter((_, k) => k !== i))}>
                  <Trash2 size={13} /> Remove this {kind}
                </Button>
              </div>
            </div>
          </details>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={items.length >= (kind === "gate" ? 20 : 40)}
        onClick={() => {
          onChange([...items, make()]);
          toggle(items.length, true);
        }}
      >
        <Plus size={14} /> Add a {kind}
      </Button>
    </div>
  );
}

/** How the template does for an example operation, with the rules as they are now: score, why, or why it is left out. */
function TryIt({ fit, name }: { fit: Fit; name: string }) {
  const [source, setSource] = useState("p3pl");
  const answers: Answers = useMemo(() => {
    if (source === "mine") {
      try {
        const saved = JSON.parse(localStorage.getItem(ANSWERS_STORE) ?? "null");
        if (saved) return { ...defaults(), ...saved };
      } catch {
        /* nothing saved */
      }
      return defaults();
    }
    if (source === "defaults") return defaults();
    return presetAnswers(PRESETS.find((p) => p.id === source)?.answers ?? {});
  }, [source]);
  const result = useMemo(() => score({ id: "preview", name, fit }, derive(answers)), [fit, name, answers]);
  const out = result.excluded.length > 0;
  return (
    <div className="catalog-tryit">
      <label className="catalog-field">
        <span>Try it on</span>
        <select aria-label="Example operation" value={source} onChange={(e) => setSource(e.target.value)}>
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value="defaults">The starting answers</option>
          <option value="mine">My answers in “Find a solution”</option>
        </select>
      </label>
      <div className="catalog-tryit-result" role="status">
        {out ? (
          <>
            <strong className="is-out">Left out</strong>
            {result.excluded.map((e) => (
              <p key={e.label}>✕ {e.label}{e.why ? ` — ${e.why}` : ""}</p>
            ))}
          </>
        ) : (
          <>
            <p className="catalog-tryit-score">
              <b>{result.score}</b> {fitWord(result.score)}
            </p>
            {result.hits.length === 0 ? <p>No rule triggered — base score 40.</p> : [...result.hits].sort((a, b) => b.points - a.points).map((h) => (
              <p key={h.label}>
                <b className={h.points > 0 ? "is-plus" : "is-minus"}>
                  {h.points > 0 ? "+" : ""}
                  {h.points}
                </b>{" "}
                {h.label}
              </p>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/** The rules of a template: where it sits, when it is left out, and what earns or costs it points. */
export function FitEditor({ fit, onChange, name }: { fit: Fit | null; onChange: (fit: Fit | null) => void; name: string }) {
  if (!fit)
    return (
      <section className="catalog-editor-section">
        <header>
          <h3>Template of the guided search</h3>
          <p>
            A template stands for a type of solution (selective racking, a shuttle AS/RS…). “Find a solution” ranks the templates for a visitor’s
            operation using the rules written here. This entry is a plain product for now.
          </p>
        </header>
        <div>
          <Button type="button" variant="outline" onClick={() => onChange(blankFit())}>
            <Target size={14} /> Make it a template
          </Button>
        </div>
      </section>
    );
  const patch = (next: Partial<Fit>) => onChange({ ...fit, ...next });
  const layer = LAYER_OPTIONS.find((l) => l.value === fit.layer)!;
  return (
    <>
      <section className="catalog-editor-section">
        <header>
          <h3>Where it fits</h3>
          <p>The layer it works in, how automated it is, and how much one of its resources can handle.</p>
        </header>
        <div className="catalog-form-grid">
          <label className="catalog-field">
            <span>Layer</span>
            <Select
              aria-label="Layer"
              value={fit.layer}
              onValueChange={(v) => {
                const next = v as Layer;
                patch(next === "pallet" ? { layer: next, density: fit.density ?? 0.3, max_height: fit.max_height ?? 10 } : { layer: next, density: undefined, max_height: undefined });
              }}
              options={LAYER_OPTIONS.map((l) => ({ value: l.value, label: l.label }))}
            />
          </label>
          <label className="catalog-field">
            <span>Automation level</span>
            <Select
              aria-label="Automation level"
              value={String(fit.level)}
              onValueChange={(v) => patch({ level: Number(v) as 0 | 1 | 2 })}
              options={LEVEL_NAME.map((n, i) => ({ value: String(i), label: n }))}
            />
          </label>
          <label className="catalog-field">
            <span>Resource</span>
            <input maxLength={80} placeholder="reach trucks, cranes, pickers…" value={fit.resource} onChange={(e) => patch({ resource: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>Rate per resource ({layer.unit})</span>
            <input type="number" min={0} step="any" value={fit.rate} onChange={(e) => patch({ rate: Math.max(0, parseFloat(e.target.value) || 0) })} />
          </label>
          {fit.layer === "pallet" && (
            <>
              <label className="catalog-field">
                <span>Density (pallet positions per m² per level)</span>
                <input type="number" min={0} max={5} step="0.01" value={fit.density ?? 0} onChange={(e) => patch({ density: Math.max(0, parseFloat(e.target.value) || 0) })} />
              </label>
              <label className="catalog-field">
                <span>Highest practical storage height (m)</span>
                <input type="number" min={0} max={100} step="0.5" value={fit.max_height ?? 0} onChange={(e) => patch({ max_height: Math.max(0, parseFloat(e.target.value) || 0) })} />
              </label>
            </>
          )}
        </div>
        <p className="catalog-note">These figures are planning allowances, not supplier commitments: they set the sizing (how many resources, how much floor).</p>
      </section>

      <section className="catalog-editor-section">
        <header>
          <h3>Left out when…</h3>
          <p>If one of these is true the template is not proposed, and the visitor sees the reason.</p>
        </header>
        <RuleList<Gate>
          kind="gate"
          items={fit.gates}
          onChange={(gates) => patch({ gates })}
          make={() => ({ when: fromGroup({ mode: "all", atoms: [newAtom("H")] }), label: "", why: "" })}
          empty="No gate: the template is always proposed."
        />
      </section>

      <section className="catalog-editor-section">
        <header>
          <h3>Scoring rules</h3>
          <p>It starts at 40. Each rule that is true adds or removes its points; the score stays between 0 and 100.</p>
        </header>
        <RuleList<Rule>
          kind="rule"
          items={fit.rules}
          onChange={(rules) => patch({ rules })}
          make={() => ({ when: fromGroup({ mode: "all", atoms: [newAtom("H")] }), points: 10, label: "", why: "" })}
          empty="No rule: the template always scores 40."
        />
      </section>

      <section className="catalog-editor-section">
        <header>
          <h3>Try the rules</h3>
          <p>How this template does for an example operation, as the rules are now (even before you save).</p>
        </header>
        <TryIt fit={fit} name={name} />
      </section>

      <div className="catalog-danger">
        <Button type="button" variant="ghost" onClick={() => onChange(null)}>
          <Trash2 size={15} /> Stop being a template (keeps it as a product)
        </Button>
      </div>
    </>
  );
}

/** What stops a template from being saved, in words (the server checks the same). */
export const fitProblem = (fit: Fit | null): string =>
  fit && [...fit.gates, ...fit.rules].some((r) => !r.label.trim()) ? "Give every gate and every scoring rule a label." : "";
