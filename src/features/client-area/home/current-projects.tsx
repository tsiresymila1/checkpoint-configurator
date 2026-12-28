import { FileText } from "lucide-react";
import { useArea } from "@/features/client-area/area";
import { jobPicture, type MyJob } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { isRunning, placeOf } from "@/features/client-area/projects/progress";
import ProjectTag from "@/features/client-area/projects/project-tag";
import StepBar from "@/features/client-area/projects/step-bar";
import { Empty } from "@/features/client-area/ui/card";
import { LinkButton, TextLink } from "@/features/client-area/ui/links";

const SHOWN = 3;

/** The projects in progress, or the last one delivered. */
export default function CurrentProjects() {
  const { t } = useLanguage();
  const { jobs } = useArea();
  const running = jobs.filter(isRunning);
  const latest = [...jobs].sort((a, b) => (b.delivered_on ?? "").localeCompare(a.delivered_on ?? "")).slice(0, 1);
  const shown = (running.length ? running : latest).slice(0, SHOWN);
  const title = running.length > 1 ? "Current projects" : running.length ? "Current project" : "Your latest project";
  return (
    <section className="mb-8">
      {!jobs.length && (
        <Empty title="No project yet" text="Your company administrator or your Checkpoint contact can give you access." />
      )}
      {jobs.length > 0 && (
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{t(title)}</h2>
          {jobs.length > shown.length && <TextLink to="/my/projects">{`${t("All projects")} (${jobs.length})`}</TextLink>}
        </div>
      )}
      <div className="grid gap-4">
        {shown.map((job) => (
          <CurrentProject key={job.id} job={job} />
        ))}
      </div>
    </section>
  );
}

function CurrentProject({ job }: { job: MyJob }) {
  const { t } = useLanguage();
  return (
    <article className="grid overflow-hidden rounded-lg border border-border bg-card md:grid-cols-[minmax(0,17rem)_1fr]">
      <img src={jobPicture(job)} alt="" className="h-44 w-full object-cover md:h-full" />
      <div className="flex flex-col gap-4 p-5">
        <div>
          <h3 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
            {job.name} <ProjectTag job={job} />
          </h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{placeOf(job)}</p>
        </div>
        {job.stages.length > 0 ? <StepBar stages={job.stages} /> : <p className="max-w-[65ch] text-sm">{job.description}</p>}
        <div className="mt-auto flex flex-wrap gap-2">
          <LinkButton to={`/my/projects/${job.id}`}>{t("Open the project")}</LinkButton>
          <LinkButton to={`/my/projects/${job.id}?tab=documents`} outline>
            <FileText aria-hidden /> {t("Documents")}
          </LinkButton>
        </div>
      </div>
    </article>
  );
}
