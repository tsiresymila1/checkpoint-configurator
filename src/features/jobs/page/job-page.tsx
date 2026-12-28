import { useEffect, useState } from "react";
import { useParams } from "react-router";
import DesignsPanel from "@/features/jobs/page/designs-panel";
import JobHeader from "@/features/jobs/page/job-header";
import { readJob } from "@/features/jobs/job-api";
import StageTrack from "@/features/jobs/stages/stage-track";
import StagesPanel from "@/features/jobs/stages/stages-panel";
import SystemsPanel from "@/features/jobs/systems/systems-panel";
import type { Job } from "@/features/jobs/types";

export default function JobPage() {
  const { jobId = "" } = useParams();
  const [job, setJob] = useState<Job>();
  const [error, setError] = useState("");

  useEffect(() => {
    setJob(undefined);
    setError("");
    readJob(jobId).then(setJob, (reason: Error) => setError(reason.message));
  }, [jobId]);

  if (error) return <p className="workspace-page" role="alert">{error}</p>;
  if (!job) return <p className="workspace-page" role="status">Loading the project...</p>;
  return (
    <div className="workspace-page">
      <JobHeader job={job} onChange={setJob} />
      <StageTrack stages={job.stages} />
      <div className="mt-10 grid items-start gap-10 xl:grid-cols-[1.7fr_1fr]">
        <StagesPanel jobId={job.id} stages={job.stages} onChange={(stages) => setJob({ ...job, stages })} />
        <div className="grid gap-10">
          <DesignsPanel designs={job.designs} />
          <SystemsPanel jobId={job.id} systems={job.systems} onChange={(systems) => setJob({ ...job, systems })} />
        </div>
      </div>
    </div>
  );
}
