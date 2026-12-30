import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isStaff, useAuth } from "@/features/auth/auth-provider";
import { lite, type ReceivedCard } from "../api";
import Problems from "./problems";
import { day, VERDICTS } from "./project-card";

/** For the team: the studies the agents and the customers have sent. */
export default function ReceivedPage() {
  const staff = isStaff(useAuth().user!),
    [list, setList] = useState<ReceivedCard[]>(),
    [error, setError] = useState("");
  useEffect(() => { if (staff) lite.received().then(setList, (e: Error) => setError(e.message)); }, [staff]);
  if (!staff) return <Navigate to="/wizard-lite" replace />;
  return (
    <>
      <div className="wl-title"><div><h1>Received</h1><p>Studies sent to Checkpoint, as they were when they were sent.</p></div></div>
      {error && <p className="message error" role="alert">{error}</p>}
      {list && !list.length && <p className="wl-empty">Nothing received yet. A study arrives here when its author chooses Send to Checkpoint.</p>}
      {!!list?.length && (
        <Table>
          <TableHeader><TableRow><TableHead>Project</TableHead><TableHead>From</TableHead><TableHead>Building</TableHead><TableHead>Positions</TableHead><TableHead>Result</TableHead><TableHead>Sent</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="whitespace-normal"><Link className="font-medium underline underline-offset-3" to={`/wizard-lite/received/${p.id}`}>{p.name}</Link><p className="text-xs text-muted-foreground">{[p.customer, p.location].filter(Boolean).join(", ")}</p></TableCell>
                <TableCell className="whitespace-normal">{p.sender.name}<p className="text-xs text-muted-foreground">{[p.sender.company, p.sender.email].filter(Boolean).join(", ")}</p></TableCell>
                <TableCell>{p.summary.sqft.toLocaleString("en-CA")} sqft</TableCell>
                <TableCell>{p.summary.positions.toLocaleString("en-CA")}</TableCell>
                <TableCell><span className="wl-state" data-kind={p.summary.verdict}>{VERDICTS[p.summary.verdict]}</span></TableCell>
                <TableCell>{day(p.sent_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Problems />
    </>
  );
}
