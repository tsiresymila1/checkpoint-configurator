import { useMemo } from "react";
import { CRITERIA, type Criterion } from "./fit/criteria";
import { derive, holds, type Answers } from "./fit/engine";
import { note } from "./fit/notes";
import { sliderPosition, sliderValue } from "./fit/slider";
import { FEET_PER_METER, INCHES_PER_METER } from "./units";

const GROUPS = [...new Set(CRITERIA.map((c) => c.group))];
/** "Medium (3–7 yrs)" → "Medium": the short word on a segmented button. */
const short = (label: string) => label.split(" (")[0].split(" — ")[0];

/** The guided questions: what the visitor says about the operation. Each answer shows what it means for the design. */
export function Questions({
  answers,
  onChange,
  tagged = [],
  only,
}: {
  answers: Answers;
  onChange: (patch: Answers) => void;
  /** Questions whose answer came from the project (marked, so the visitor knows it was not typed). */
  tagged?: string[];
  /** Ask only the questions of this group (a step of the entry questions). */
  only?: string;
}) {
  const d = useMemo(() => derive(answers), [answers]);
  const asked = (c: Criterion) => !c.show || holds(c.show, answers);
  const mark = (c: Criterion) => (tagged.includes(c.id) ? <em className="catalog-find-tag">from project</em> : null);

  function field(c: Criterion) {
    const explanation = note(c.id, d);
    if (c.type === "toggle")
      return (
        <label key={c.id} className={`catalog-find-toggle ${answers[c.id] ? "is-on" : ""}`}>
          <input type="checkbox" checked={!!answers[c.id]} onChange={(e) => onChange({ [c.id]: e.target.checked })} />
          <span>{c.label}</span>
        </label>
      );
    if (c.type === "select") {
      const options = c.options!;
      const same = (v: string | number) => String(answers[c.id]) === String(v);
      const pick = (raw: string) => onChange({ [c.id]: typeof options[0][0] === "number" ? Number(raw) : raw });
      return (
        <div key={c.id} className="catalog-find-field">
          <span className="catalog-find-label">
            {c.label}
            {mark(c)}
          </span>
          {options.length <= 3 ? (
            <div className="catalog-find-seg" role="radiogroup" aria-label={c.label}>
              {options.map(([value, label]) => (
                <button key={String(value)} type="button" role="radio" aria-checked={same(value)} title={label} onClick={() => pick(String(value))}>
                  {short(label)}
                </button>
              ))}
            </div>
          ) : (
            <select aria-label={c.label} value={String(answers[c.id])} onChange={(e) => pick(e.target.value)}>
              {options.map(([value, label]) => (
                <option key={String(value)} value={String(value)}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </div>
      );
    }
    const value = Number(answers[c.id]) || 0;
    const slider = c.range && (
      <input
        type="range"
        className="catalog-find-range"
        min={0}
        max={1000}
        aria-label={`${c.label} slider`}
        value={sliderPosition(c, value)}
        style={{ ["--pct" as string]: `${sliderPosition(c, value) / 10}%` }}
        onChange={(e) => onChange({ [c.id]: sliderValue(c, +e.target.value) })}
      />
    );
    // A length is typed and shown in feet (large) or inches (small); the answer is kept in metres for the rules.
    const factor = c.shown === "ft" ? FEET_PER_METER : c.shown === "in" ? INCHES_PER_METER : 1;
    const shownValue = c.shown ? Math.round((answers[c.id] as number) * factor * (c.shown === "ft" ? 10 : 1)) / (c.shown === "ft" ? 10 : 1) : (answers[c.id] as number);
    const input = (
      <input
        type="number"
        min={0}
        step={c.shown ? 1 : c.step || 1}
        aria-label={c.label}
        value={shownValue}
        onChange={(e) => onChange({ [c.id]: (parseFloat(e.target.value) || 0) / factor })}
      />
    );
    return (
      <div key={c.id} className={`catalog-find-field ${c.hero ? "is-hero" : ""}`}>
        <div className="catalog-find-numrow">
          <span className="catalog-find-label">
            {c.label}
            {mark(c)}
          </span>
          <span className="catalog-find-box">
            {input}
            {(c.shown || c.unit) && <small>{c.shown ?? c.unit}</small>}
          </span>
        </div>
        {slider}
        {explanation && <p className="catalog-find-note">{explanation}</p>}
      </div>
    );
  }

  return (
    <div className="catalog-find-questions">
      {GROUPS.filter((g) => !only || g === only).map((group) => {
        const shown = CRITERIA.filter((c) => c.group === group && asked(c));
        if (!shown.length) return null;
        return (
          <section key={group} className="catalog-find-group" aria-label={group}>
            <h3>{group}</h3>
            {shown.map(field)}
          </section>
        );
      })}
      {!only && <p className="catalog-find-hint">Peak rates are design-hour volumes. Growth is applied on top before scoring.</p>}
    </div>
  );
}
