import { Upload } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { MyFile, MyJob } from "@/features/client-area/client-api";
import FileRow from "@/features/client-area/documents/file-row";
import SendWindow from "@/features/client-area/documents/send-window";
import { useLanguage } from "@/features/client-area/language";
import { matches } from "@/features/client-area/search";
import { Empty, Quiet } from "@/features/client-area/ui/card";
import ListSearch from "@/features/client-area/ui/list-search";

/** The documents of one project, by category. */
export default function DocumentsTab({ job, files }: { job: MyJob; files: MyFile[] }) {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);
  const shown = files.filter((file) => matches(search, file.name, t(file.category)));
  const categories = [...new Set(shown.map((file) => file.category))].sort((a, b) => t(a).localeCompare(t(b)));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <Quiet>{t("Documents from your Checkpoint team. You can also send us a file.")}</Quiet>
        <Button variant="outline" size="lg" className="px-4" onClick={() => setSending(true)}>
          <Upload aria-hidden /> {t("Send a document")}
        </Button>
      </div>
      {files.length > 0 ? (
        <ListSearch placeholder="Search documents" value={search} onChange={setSearch} />
      ) : (
        <Empty title="No document yet" text="Documents appear here as soon as your Checkpoint team shares them." />
      )}
      {files.length > 0 && !shown.length && <Quiet>{t("Nothing matches your search.")}</Quiet>}
      {categories.map((category) => (
        <section key={category} className="mb-4 rounded-lg border border-border bg-card px-5 py-1">
          <h2 className="pt-3 pb-1 text-base font-semibold">{t(category)}</h2>
          {shown.filter((file) => file.category === category).map((file) => (
            <FileRow key={file.id} file={file} />
          ))}
        </section>
      ))}
      {sending && <SendWindow job={job} onClose={() => setSending(false)} />}
    </>
  );
}
