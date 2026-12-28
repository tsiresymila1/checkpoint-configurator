import { Link } from "react-router";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { JobRow } from "@/features/jobs/types";

export default function JobTable({ jobs }: { jobs: JobRow[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Project</TableHead>
          <TableHead>Client</TableHead>
          <TableHead>Current stage</TableHead>
          <TableHead>Progress</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {jobs.map((job) => (
          <Row key={job.id} job={job} />
        ))}
      </TableBody>
    </Table>
  );
}

function Row({ job }: { job: JobRow }) {
  return (
    <TableRow>
      <TableCell className="whitespace-normal">
        <Link to={`/projects/${job.id}`} className="font-medium hover:underline">
          {job.name}
        </Link>
        <p className="mt-0.5 text-xs text-muted-foreground">{[job.deal, job.city].filter(Boolean).join(" · ")}</p>
      </TableCell>
      <TableCell className="whitespace-normal">{job.client}</TableCell>
      <TableCell>
        {job.current_stage || (job.stages ? "Finished" : "-")}
        {job.late && <span className="ml-2 text-xs font-medium text-destructive">Late</span>}
      </TableCell>
      <TableCell className="tabular-nums text-muted-foreground">
        {job.stages ? `${job.stages_done} of ${job.stages}` : "No stages yet"}
      </TableCell>
    </TableRow>
  );
}
