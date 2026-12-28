import DesignsPanel from "@/features/jobs/designs/designs-panel";
import FilesPanel from "@/features/jobs/files/files-panel";
import type { TabProps } from "@/features/jobs/page/job-page";
import StagesPanel from "@/features/jobs/stages/stages-panel";
import SystemsPanel from "@/features/jobs/systems/systems-panel";
import TasksPanel from "@/features/jobs/tasks/tasks-panel";
import TeamPanel from "@/features/jobs/team/team-panel";

/** The work of the team on the project. */
export default function WorkTab({ job, change }: TabProps) {
  return (
    <div className="grid items-start gap-10 xl:grid-cols-[1.7fr_1fr]">
      <div className="grid gap-10">
        <StagesPanel jobId={job.id} stages={job.stages} onChange={(stages) => change({ stages })} />
        <TasksPanel jobId={job.id} tasks={job.tasks} stages={job.stages} onChange={(tasks) => change({ tasks })} />
        <FilesPanel jobId={job.id} fromZoho={job.from_zoho} files={job.files} onChange={(files) => change({ files })} />
      </div>
      <div className="grid gap-10">
        <DesignsPanel jobId={job.id} designs={job.designs} onChange={(designs) => change({ designs })} />
        <SystemsPanel jobId={job.id} systems={job.systems} onChange={(systems) => change({ systems })} />
        <TeamPanel jobId={job.id} team={job.team} onChange={(team) => change({ team })} />
      </div>
    </div>
  );
}
