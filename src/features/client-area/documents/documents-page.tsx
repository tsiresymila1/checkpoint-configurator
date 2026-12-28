import { useState } from "react";
import { Input } from "@/components/ui/input";
import FileList from "@/features/client-area/documents/file-list";
import { useLanguage } from "@/features/client-area/language";
import { useArea } from "@/features/client-area/layout/client-layout";
import { matches } from "@/features/client-area/search";
import { Empty } from "@/features/jobs/page/panel";

/** Every document of every project, the newest first. */
export default function DocumentsPage() {
  const { t } = useLanguage();
  const { files } = useArea();
  const [search, setSearch] = useState("");
  const shown = files.filter((file) => matches(search, file.name, file.job_name, t(file.category)));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
        <h1 className="m-0">{t("Documents")}</h1>
        {files.length > 0 && (
          <Input
            type="search"
            aria-label={t("Search documents")}
            placeholder={t("Search documents")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-11 w-full sm:w-72"
          />
        )}
      </div>
      {files.length > 0 && !shown.length ? (
        <Empty>{t("Nothing matches your search.")}</Empty>
      ) : (
        <FileList files={shown} showProject />
      )}
    </>
  );
}
