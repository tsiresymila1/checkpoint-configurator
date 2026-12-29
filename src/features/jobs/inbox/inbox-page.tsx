import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import FileRow from "@/features/jobs/files/file-row";
import { readInbox, type InboxJob } from "@/features/jobs/inbox/inbox-api";
import IssueRow from "@/features/jobs/issues/issue-row";
import { useAction } from "@/features/jobs/use-action";
import { lite, type ReceivedCard } from "@/wizard-lite/api";

/** Everything the clients and the partners sent that the team has not handled yet. */
export default function InboxPage() {
  const [jobs, setJobs] = useState<InboxJob[]>();
  const [liteStudies, setLiteStudies] = useState<ReceivedCard[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    void readInbox().then(setJobs, (reason: Error) => setError(reason.message));
    void lite.received().then(setLiteStudies, (reason: Error) => setError(reason.message));
  }, []);
  useEffect(load, [load]);
  return (
    <div className="workspace-page">
      <div className="workspace-page-title">
        <div>
          <h1>Client inbox</h1>
          <p>Problems to answer and files to accept, on every project you can open.</p>
        </div>
      </div>
      {error && <p className="message error" role="alert">{error}</p>}
      <section className="mb-8">
        <h2 className="mb-3 text-base font-medium">Warehouse Wizard Lite studies</h2>
        {!liteStudies.length && <p className="text-sm text-muted-foreground">No Lite studies have been sent yet.</p>}
        <ul className="grid max-w-4xl gap-2">
          {liteStudies.map((study) => <li key={study.id} className="rounded-md border border-border p-3">
            <Link to={`/wizard-lite/received/${study.id}`} className="font-medium hover:underline">{study.name}</Link>
            <p className="text-xs text-muted-foreground">{study.sender.name}{study.sender.company ? ` · ${study.sender.company}` : ""} · {new Date(study.sent_at * 1000).toLocaleString()}</p>
          </li>)}
        </ul>
      </section>
      {jobs?.length === 0 && <p className="py-10 text-center text-muted-foreground">Nothing is waiting for you.</p>}
      <div className="grid max-w-4xl gap-10">
        {jobs?.map((job) => (
          <Waiting key={job.id} job={job} onChange={load} />
        ))}
      </div>
    </div>
  );
}

function Waiting({ job, onChange }: { job: InboxJob; onChange: () => void }) {
  const { busy, error, run } = useAction(onChange);
  return (
    <section>
      <h2 className="m-0 border-b border-border pb-2 text-base font-medium">
        <Link to={`/projects/${job.id}?tab=client`} className="hover:underline">{job.name}</Link>
        <span className="ml-2 text-xs font-normal text-muted-foreground">{job.client} · {job.deal}</span>
      </h2>
      {error && <p className="form-error mt-3" role="alert">{error}</p>}
      <ul>
        {job.issues.map((issue) => (
          <IssueRow key={issue.id} issue={issue} onChange={onChange} />
        ))}
        {job.files.map((file) => (
          <FileRow key={file.id} jobId={job.id} file={file} busy={busy} run={run} onChange={onChange} />
        ))}
      </ul>
    </section>
  );
}
