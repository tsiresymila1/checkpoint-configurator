import { useState } from "react";
import { useAuth } from "@/features/auth/auth-provider";
import { useArea } from "@/features/client-area/area";
import { useLanguage } from "@/features/client-area/language";
import { isRunning } from "@/features/client-area/projects/progress";
import ProjectTile from "@/features/client-area/projects/project-tile";
import { isPartner } from "@/features/client-area/roles";
import { matches } from "@/features/client-area/search";
import { Empty, Quiet } from "@/features/client-area/ui/card";
import ListSearch from "@/features/client-area/ui/list-search";
import PageHead from "@/features/client-area/ui/page-head";
import Pager, { usePages } from "@/features/client-area/ui/pager";

export default function ProjectsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { jobs, company } = useArea();
  const [search, setSearch] = useState("");
  const found = jobs.filter((job) => matches(search, job.name, job.deal, job.city, job.client));
  const { rows, ...pager } = usePages(
    found.sort((a, b) => Number(isRunning(b)) - Number(isRunning(a))),
    search,
  );
  return (
    <>
      <PageHead title="Your projects" text={isPartner(user!) ? "Projects you work on, by client." : company} />
      {!jobs.length && (
        <Empty title="No project yet" text="Your company administrator or your Checkpoint contact can give you access." />
      )}
      {jobs.length > 6 && <ListSearch placeholder="Search projects" value={search} onChange={setSearch} />}
      {jobs.length > 0 && !rows.length && <Quiet>{t("Nothing matches your search.")}</Quiet>}
      <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((job) => (
          <ProjectTile key={job.id} job={job} />
        ))}
      </div>
      <Pager {...pager} />
    </>
  );
}
