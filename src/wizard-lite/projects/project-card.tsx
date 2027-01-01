import { Link } from "react-router";
import RowMenu from "@/features/jobs/page/row-menu";
import type { ProjectCard as Card } from "../api";
import MiniPlan from "./mini-plan";

export const VERDICTS = { fit: "Good fit", small: "Too small", large: "Too large", incompatible: "Not compatible", unknown: "In progress" };
export const day = (seconds: number) => new Date(seconds * 1000).toLocaleDateString("en-CA", { day: "numeric", month: "short", year: "numeric" });
const n = (v: number) => v.toLocaleString("en-CA", { maximumFractionDigits: 0 });

export default function ProjectCard({ project: p, onCopy, onDelete }: { project: Card; onCopy: () => void; onDelete: () => void }) {
  return (
    <article className="wl-card">
      <Link to={`/wizard-lite/p/${p.id}`} aria-label={`Open ${p.name}`}><MiniPlan summary={p.summary} /></Link>
      <div>
        <h2><Link to={`/wizard-lite/p/${p.id}`}>{p.name}</Link></h2>
        <RowMenu label={`Actions for ${p.name}`} actions={[{ label: "Duplicate", onSelect: onCopy }, { label: "Delete", onSelect: onDelete }]} />
        <p>{[p.customer, p.location].filter(Boolean).join(", ") || "No customer yet"}</p>
        <dl>
          <div><dt>Building</dt><dd>{n(p.summary.sqft)} sqft</dd></div>
          <div><dt>Positions</dt><dd>{n(p.summary.positions)}</dd></div>
        </dl>
        <footer><span className="wl-state" data-kind={p.summary.verdict}>{VERDICTS[p.summary.verdict]}</span><small>{p.warned_at ? "Deleted soon: open it to keep it" : p.sent_at ? `Sent ${day(p.sent_at)}` : `Changed ${day(p.updated_at)}`}</small></footer>
      </div>
    </article>
  );
}
