import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, Check, ClipboardCopy, LocateFixed, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  OUTCOMES,
  createVisits,
  deleteVisit,
  getPosition,
  listVisits,
  outcomeLabel,
  patchVisit,
  visitText,
  visitWhen,
  type Visit,
  type VisitInput,
} from "./geoview-visits";

/** Loads visits (optionally one record's) and reloads them on demand. */
export function useVisits(params: Record<string, string>) {
  const [visits, setVisits] = useState<Visit[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const key = JSON.stringify(params);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setVisits(await listVisits(JSON.parse(key)));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [key]);
  useEffect(() => void reload(), [reload]);
  return { visits, error, loading, reload };
}

/** The visits as rows: check in a planned one, copy a note for Zoho, delete your own. */
export function VisitList({
  visits,
  reload,
  showRecord = true,
}: {
  visits: Visit[];
  reload: () => Promise<void>;
  showRecord?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null),
    [outcome, setOutcome] = useState("visited"),
    [note, setNote] = useState(""),
    [here, setHere] = useState(true),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");

  async function checkIn(visit: Visit) {
    setBusy(true);
    setMessage("");
    try {
      const at = here ? await getPosition() : null;
      await patchVisit(visit.id, {
        status: "done",
        outcome,
        note,
        ...(at ? { check_in: at } : {}),
      });
      setOpen(null);
      setNote("");
      if (here && !at) setMessage("Checked in without a location (your browser did not share it).");
      await reload();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(visit: Visit) {
    setBusy(true);
    try {
      await deleteVisit(visit.id);
      await reload();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy(visit: Visit) {
    try {
      await navigator.clipboard.writeText(visitText(visit));
      setMessage("Copied: paste it into a Zoho note.");
    } catch {
      setMessage("Your browser did not allow copying.");
    }
  }

  if (!visits.length) return <p className="geoview-tools-hint">No visit yet.</p>;
  return (
    <>
      <ul className="geoview-tools-list geoview-visit-list">
        {visits.map((visit) => (
          <li key={visit.id} className="geoview-visit">
            <div className="geoview-visit-head">
              <span className="geoview-tools-name">
                <strong>{showRecord ? visit.record_name : visitWhen(visit)}</strong>
                <span>
                  {showRecord && `${visitWhen(visit)} · `}
                  {visit.status === "done" ? outcomeLabel(visit.outcome) || "Done" : "Planned"}
                  {!visit.mine && visit.owner ? ` · ${visit.owner}` : ""}
                </span>
              </span>
              {visit.mine && visit.status === "planned" && (
                <Button variant="outline" onClick={() => setOpen(open === visit.id ? null : visit.id)}>
                  <Check size={14} /> Check in
                </Button>
              )}
              <Button variant="ghost" size="icon" aria-label="Copy as a Zoho note" onClick={() => void copy(visit)}>
                <ClipboardCopy size={14} />
              </Button>
              {visit.mine && (
                <Button variant="ghost" size="icon" aria-label="Delete this visit" disabled={busy} onClick={() => void remove(visit)}>
                  <Trash2 size={14} />
                </Button>
              )}
            </div>
            {visit.note && <p className="geoview-visit-note">{visit.note}</p>}
            {open === visit.id && (
              <div className="geoview-visit-form">
                <select className="geoview-field" value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="Outcome">
                  {OUTCOMES.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <textarea className="geoview-field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} placeholder="Note (what was said, what to do next)" aria-label="Visit note" />
                <label className="geoview-tools-check">
                  <input type="checkbox" checked={here} onChange={(e) => setHere(e.target.checked)} />
                  <LocateFixed size={13} /> Check in with my location
                </label>
                <Button disabled={busy} onClick={() => void checkIn(visit)}>
                  <Check size={14} /> {busy ? "Saving…" : "Confirm check-in"}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {message && <p className="geoview-tools-hint" role="status">{message}</p>}
    </>
  );
}

/** Log a visit now (checked in) or plan one for a date. */
export function VisitForm({
  record,
  reload,
}: {
  record: Pick<VisitInput, "record_key" | "module" | "record_name" | "address" | "lat" | "lng">;
  reload: () => Promise<void>;
}) {
  const [outcome, setOutcome] = useState("visited"),
    [note, setNote] = useState(""),
    [date, setDate] = useState(""),
    [here, setHere] = useState(true),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");

  async function save(status: "done" | "planned") {
    if (status === "planned" && !date) return setMessage("Pick the date of the visit.");
    setBusy(true);
    setMessage("");
    try {
      const at = status === "done" && here ? await getPosition() : null;
      await createVisits([
        {
          ...record,
          status,
          outcome: status === "done" ? outcome : "",
          note,
          planned_for: status === "planned" ? date : "",
          ...(at ? { check_in: at } : {}),
        },
      ]);
      setNote("");
      setMessage(status === "done" ? "Visit logged." : "Visit planned.");
      await reload();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="geoview-visit-form">
      <select className="geoview-field" value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="Outcome">
        {OUTCOMES.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <textarea className="geoview-field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} placeholder="Note (what was said, what to do next)" aria-label="Visit note" />
      <label className="geoview-tools-check">
        <input type="checkbox" checked={here} onChange={(e) => setHere(e.target.checked)} />
        <LocateFixed size={13} /> Check in with my location
      </label>
      <div className="geoview-tools-row">
        <Button disabled={busy} onClick={() => void save("done")}>
          <Check size={14} /> Log visit now
        </Button>
        <input className="geoview-field" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Planned date" />
        <Button variant="outline" disabled={busy} onClick={() => void save("planned")}>
          <CalendarPlus size={14} /> Plan visit
        </Button>
      </div>
      {message && <p className="geoview-tools-hint" role="status">{message}</p>}
    </div>
  );
}

/** The Visits tab: planned and done visits of the team, with a check-in on your own planned ones. */
export function VisitsPanel({ token }: { token: number }) {
  const [status, setStatus] = useState(""),
    [onlyMine, setOnlyMine] = useState(false);
  const { visits, error, loading, reload } = useVisits({
    ...(status ? { status } : {}),
    ...(onlyMine ? { only_mine: "true" } : {}),
    token: String(token),
  });
  return (
    <div className="geoview-tools-body">
      <div className="geoview-tools-row">
        <select className="geoview-field" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Visit status">
          <option value="">Planned and done</option>
          <option value="planned">Planned</option>
          <option value="done">Done</option>
        </select>
        <label className="geoview-tools-check">
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
          Only mine
        </label>
        {loading && <span className="geoview-tools-hint">Loading…</span>}
      </div>
      {error && <p className="geoview-tools-hint" role="alert">{error}</p>}
      <VisitList visits={visits} reload={reload} />
      <p className="geoview-tools-hint">
        The visit log is kept in CPG Studio and read by the whole team. The Zoho connection is read-only, so use
        the copy button to paste a visit into a Zoho note.
      </p>
    </div>
  );
}

/** One record's visits and the form to log or plan one (in the record's panel). */
export function RecordVisits({
  record,
}: {
  record: Pick<VisitInput, "record_key" | "module" | "record_name" | "address" | "lat" | "lng">;
}) {
  const { visits, reload } = useVisits({ record_key: record.record_key });
  return (
    <section className="geoview-detail-deals" aria-label="Visits to this record">
      <h3>Visits{visits.length ? ` (${visits.length})` : ""}</h3>
      {visits.length > 0 && <VisitList visits={visits.slice(0, 5)} reload={reload} showRecord={false} />}
      <VisitForm record={record} reload={reload} />
    </section>
  );
}
