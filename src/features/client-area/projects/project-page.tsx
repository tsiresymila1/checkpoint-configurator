import { ArrowLeft } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { useArea } from "@/features/client-area/area";
import { jobPicture, type MyJob } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import ReportButton from "@/features/client-area/issues/report-button";
import { deliveredText, isRunning, placeOf } from "@/features/client-area/projects/progress";
import { tabsOf, useProjectParts } from "@/features/client-area/projects/project-tabs";
import { Empty } from "@/features/client-area/ui/card";
import Tabs from "@/features/client-area/ui/tabs";

export default function ProjectPage() {
  const { jobId } = useParams();
  const { t } = useLanguage();
  const job = useArea().jobs.find((item) => item.id === jobId);
  return (
    <>
      <Link to="/my/projects" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground! hover:underline">
        <ArrowLeft aria-hidden className="size-4" /> {t("All projects")}
      </Link>
      {job ? (
        <Project key={job.id} job={job} />
      ) : (
        <Empty title="Page not available" text="It does not exist, or you do not have access to it." />
      )}
    </>
  );
}

function Project({ job }: { job: MyJob }) {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const tabs = tabsOf(useProjectParts(job), user!);
  const current = tabs.find((tab) => tab.key === params.get("tab")) ?? tabs[0];
  return (
    <>
      <Head job={job} />
      <Tabs tabs={tabs} current={current.key} />
      <div key={current.key} className="fade-in">
        {current.content}
      </div>
    </>
  );
}

function Head({ job }: { job: MyJob }) {
  const language = useLanguage();
  const state = isRunning(job) ? language.t("in progress") : deliveredText(job, language);
  return (
    <header className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-center">
      <img src={jobPicture(job)} alt="" className="aspect-[3/2] w-full rounded-lg object-cover sm:w-52" />
      <div>
        <h1 className="text-2xl!">{job.name}</h1>
        {job.description && <p className="mt-1 max-w-[75ch] text-muted-foreground">{job.description}</p>}
        <p className="mt-1 text-muted-foreground">{[placeOf(job), state].join(" · ")}</p>
        <div className="mt-3">
          <ReportButton jobs={[job]} outline />
        </div>
      </div>
    </header>
  );
}
