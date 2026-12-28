import { useEffect, useState } from "react";
import { useParams } from "react-router";
import DesignsPanel from "@/features/jobs/designs/designs-panel";
import FilesPanel from "@/features/jobs/files/files-panel";
import JobHeader from "@/features/jobs/page/job-header";
import { readJob } from "@/features/jobs/job-api";
import StageTrack from "@/features/jobs/stages/stage-track";
import StagesPanel from "@/features/jobs/stages/stages-panel";
import SystemsPanel from "@/features/jobs/systems/systems-panel";
import TasksPanel from "@/features/jobs/tasks/tasks-panel";
import TeamPanel from "@/features/jobs/team/team-panel";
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

  const change = (part: Partial<Job>) => setJob((now) => now && { ...now, ...part });

  if (error) return <p className="workspace-page" role="alert">{error}</p>;
  if (!job) return <p className="workspace-page" role="status">Loading the project...</p>;
  return (
    <div className="workspace-page">
      <JobHeader job={job} onChange={setJob} />
      <StageTrack stages={job.stages} />
      <div className="mt-10 grid items-start gap-10 xl:grid-cols-[1.7fr_1fr]">
        <div className="grid gap-10">
          <StagesPanel jobId={job.id} stages={job.stages} onChange={(stages) => change({ stages })} />
          <TasksPanel jobId={job.id} tasks={job.tasks} stages={job.stages} onChange={(tasks) => change({ tasks })} />
          <FilesPanel jobId={job.id} files={job.files} onChange={(files) => change({ files })} />
        </div>
        <div className="grid gap-10">
          <DesignsPanel jobId={job.id} designs={job.designs} onChange={(designs) => change({ designs })} />
          <SystemsPanel jobId={job.id} systems={job.systems} onChange={(systems) => change({ systems })} />
          <TeamPanel jobId={job.id} team={job.team} onChange={(team) => change({ team })} />
        </div>
      </div>
    </div>
  );
}
