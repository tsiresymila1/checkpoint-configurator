import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { readMyJob, type MyJob } from "@/features/client-area/client-api";
import FileList from "@/features/client-area/documents/file-list";
import { useLanguage } from "@/features/client-area/language";
import StageList from "@/features/client-area/projects/stage-list";
import Track from "@/features/client-area/projects/track";
import { isPartner } from "@/features/client-area/roles";
import Panel from "@/features/jobs/page/panel";
import type { System } from "@/features/jobs/types";

export default function ProjectPage() {
  const { jobId = "" } = useParams();
  const { t } = useLanguage();
  const [job, setJob] = useState<MyJob>();
  const [error, setError] = useState("");

  useEffect(() => {
    setJob(undefined);
    setError("");
    readMyJob(jobId).then(setJob, (reason: Error) => setError(reason.message));
  }, [jobId]);

  return (
    <>
      <Link to="/my/projects" className="inline-flex h-9 items-center gap-1.5 text-sm text-muted-foreground hover:underline">
        <ArrowLeft size={14} aria-hidden /> {t("All projects")}
      </Link>
      {error && <p role="alert" className="mt-4">{t(error)}</p>}
      {!error && !job && <p role="status" className="mt-4">{t("Loading the project...")}</p>}
      {job && <Project job={job} />}
    </>
  );
}

function Project({ job }: { job: MyJob }) {
  const { user } = useAuth();
  const { t, date } = useLanguage();
  const facts = [job.deal, job.city, job.delivered_on && t("Delivered {date}", { date: date(job.delivered_on) })];
  return (
    <>
      <h1 className="mt-2">{job.name}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{facts.filter(Boolean).join(" · ")}</p>
      {job.description && <p className="mt-4 max-w-[70ch] leading-relaxed">{job.description}</p>}
      <div className="mt-8">
        <Track stages={job.stages} />
      </div>
      <div className="mt-11 grid items-start gap-11 xl:grid-cols-[1.5fr_1fr]">
        <Panel title={t("Documents")}>
          <FileList files={job.files} />
        </Panel>
        <div className="grid gap-11">
          <Panel title={t(isPartner(user!) ? "Where the project is" : "Where your project is")}>
            <StageList stages={job.stages} />
          </Panel>
          {job.systems.length > 0 && (
            <Panel title={t("Systems")}>
              <Systems systems={job.systems} />
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

const Systems = ({ systems }: { systems: System[] }) => (
  <ul>
    {systems.map((system) => (
      <li key={system.id} className="border-b border-border py-3.5 text-sm">
        <p>{system.name}</p>
        {system.quantity && <p className="mt-0.5 text-xs text-muted-foreground">{system.quantity}</p>}
        {system.detail && <p className="mt-1.5 text-muted-foreground">{system.detail}</p>}
      </li>
    ))}
  </ul>
);
