import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import Tabs from "@/features/client-area/ui/tabs";
import { readJob } from "@/features/jobs/job-api";
import ClientTab from "@/features/jobs/page/client-tab";
import JobHeader from "@/features/jobs/page/job-header";
import WorkTab from "@/features/jobs/page/work-tab";
import StageTrack from "@/features/jobs/stages/stage-track";
import type { Job } from "@/features/jobs/types";

export type TabProps = { job: Job; change: (part: Partial<Job>) => void };

export default function JobPage() {
  const { jobId = "" } = useParams();
  const [params] = useSearchParams();
  const [job, setJob] = useState<Job>();
  const [error, setError] = useState("");

  useEffect(() => {
    setJob(undefined);
    setError("");
    readJob(jobId).then(setJob, (reason: Error) => setError(reason.message));
  }, [jobId]);

  const change = (part: Partial<Job>) => setJob((now) => now && { ...now, ...part });

  if (error) return <p className="workspace-page" role="alert">{error}</p>;
  if (!job) return <p className="workspace-page" role="status">Loading the project...</p>;
  const current = params.get("tab") === "client" ? "client" : "work";
  const toAnswer = job.issues.filter((issue) => issue.waiting_for === "team").length;
  const tabs = [
    { key: "work", label: "Project work" },
    { key: "client", label: "Client and suppliers", count: toAnswer },
  ];
  const Tab = current === "client" ? ClientTab : WorkTab;
  return (
    <div className="workspace-page">
      <JobHeader job={job} onChange={setJob} />
      <StageTrack stages={job.stages} />
      <div className="mt-8">
        <Tabs tabs={tabs} current={current} />
        <Tab job={job} change={change} />
      </div>
    </div>
  );
}
