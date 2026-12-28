import { useState } from "react";
import { useArea } from "@/features/client-area/area";
import FileRow from "@/features/client-area/documents/file-row";
import { isDocument } from "@/features/client-area/documents/file-kinds";
import { useLanguage } from "@/features/client-area/language";
import { placeOf } from "@/features/client-area/projects/progress";
import { matches } from "@/features/client-area/search";
import { Empty, Quiet } from "@/features/client-area/ui/card";
import ListSearch from "@/features/client-area/ui/list-search";
import PageHead from "@/features/client-area/ui/page-head";
import Pager, { usePages } from "@/features/client-area/ui/pager";

/** Every document, project by project. */
export default function DocumentsPage() {
  const { t } = useLanguage();
  const { files, jobs } = useArea();
  const [search, setSearch] = useState("");
  const all = jobs.flatMap((job) => files.filter((file) => file.job_id === job.id && isDocument(file)).map((file) => ({ file, job })));
  const found = all.filter(({ file, job }) => matches(search, file.name, t(file.category), job.name, job.deal, job.city));
  const { rows, ...pager } = usePages(found, search);
  return (
    <>
      <PageHead title="Documents" text="Everything shared with you, across all your projects." />
      {all.length ? (
        <ListSearch placeholder="Search documents, projects, categories" value={search} onChange={setSearch} />
      ) : (
        <Empty title="No document yet" text="Documents appear here as soon as your Checkpoint team shares them." />
      )}
      {all.length > 0 && !found.length && <Quiet>{t("Nothing matches your search.")}</Quiet>}
      {jobs.map((job) => {
        const own = rows.filter((row) => row.job === job);
        return own.length === 0 ? null : (
          <section key={job.id} className="mb-4 rounded-lg border border-border bg-card px-5 py-1">
            <h2 className="pt-3 pb-1 text-base font-semibold">
              {job.name} <span className="text-sm font-normal text-muted-foreground">{placeOf(job)}</span>
            </h2>
            {own.map(({ file }) => (
              <FileRow key={file.id} file={file} />
            ))}
          </section>
        );
      })}
      <Pager {...pager} />
    </>
  );
}
