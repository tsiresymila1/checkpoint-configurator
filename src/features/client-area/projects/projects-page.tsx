import { useState } from "react";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/features/client-area/language";
import { useArea } from "@/features/client-area/layout/client-layout";
import ProjectCard from "@/features/client-area/projects/project-card";
import { matches } from "@/features/client-area/search";
import { Empty } from "@/features/jobs/page/panel";

export default function ProjectsPage() {
  const { t } = useLanguage();
  const { jobs } = useArea();
  const [search, setSearch] = useState("");
  const shown = jobs.filter((job) => matches(search, job.name, job.deal, job.city));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
        <h1 className="m-0">{t("Projects")}</h1>
        {jobs.length > 5 && (
          <Input
            type="search"
            aria-label={t("Search projects")}
            placeholder={t("Search projects")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-11 w-full sm:w-72"
          />
        )}
      </div>
      {!jobs.length && <Empty>{t("No project yet. Your Checkpoint contact can give you access.")}</Empty>}
      {jobs.length > 0 && !shown.length && <Empty>{t("Nothing matches your search.")}</Empty>}
      <ul>
        {shown.map((job) => (
          <ProjectCard key={job.id} job={job} />
        ))}
      </ul>
    </>
  );
}
