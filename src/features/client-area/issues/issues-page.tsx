import { useArea } from "@/features/client-area/area";
import IssueCard from "@/features/client-area/issues/issue-card";
import ReportButton from "@/features/client-area/issues/report-button";
import { Empty } from "@/features/client-area/ui/card";
import PageHead from "@/features/client-area/ui/page-head";
import Pager, { usePages } from "@/features/client-area/ui/pager";

const RANK = { client: 0, team: 1 };

/** Every problem, those that wait for an answer first. */
export default function IssuesPage() {
  const { issues, jobs } = useArea();
  const rank = (waiting: "client" | "team" | null) => (waiting ? RANK[waiting] : 2);
  const { rows, ...pager } = usePages([...issues].sort((a, b) => rank(a.waiting_for) - rank(b.waiting_for)));
  return (
    <>
      <PageHead title="Issues" text="Problems reported on your sites and the answers of your Checkpoint team.">
        <ReportButton jobs={jobs} />
      </PageHead>
      {!issues.length && <Empty title="No problem reported" text="Reports you send, with their follow-up, will appear here." />}
      {rows.map((issue) => (
        <IssueCard key={issue.id} issue={issue} job={jobs.find((job) => job.id === issue.job_id)} />
      ))}
      <Pager {...pager} />
    </>
  );
}
