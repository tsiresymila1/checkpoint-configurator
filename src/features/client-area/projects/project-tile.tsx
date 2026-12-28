import { Link } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { jobPicture, type MyJob } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { placeOf } from "@/features/client-area/projects/progress";
import ProjectTag from "@/features/client-area/projects/project-tag";
import StepBar from "@/features/client-area/projects/step-bar";
import { isPartner } from "@/features/client-area/roles";

export default function ProjectTile({ job }: { job: MyJob }) {
  const { user } = useAuth();
  const { t, date } = useLanguage();
  const delivered = job.delivered_on && t("delivered {date}", { date: date(job.delivered_on) });
  return (
    <Link
      to={`/my/projects/${job.id}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-border bg-card transition hover:border-ring"
    >
      <span className="block aspect-[3/2] overflow-hidden">
        <img src={jobPicture(job)} alt="" className="size-full object-cover transition duration-500 group-hover:scale-[1.03]" />
      </span>
      <span className="grid gap-3 p-4">
        <span>
          <span className="flex flex-wrap items-center gap-2 font-heading text-lg font-semibold">
            {job.name} <ProjectTag job={job} />
          </span>
          <span className="text-xs text-muted-foreground">
            {[isPartner(user!) && job.client, placeOf(job), delivered].filter(Boolean).join(" · ")}
          </span>
        </span>
        {!delivered && job.stages.length > 0 && <StepBar stages={job.stages} />}
      </span>
    </Link>
  );
}
