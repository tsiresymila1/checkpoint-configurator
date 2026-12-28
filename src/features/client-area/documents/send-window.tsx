import { useState } from "react";
import { useArea } from "@/features/client-area/area";
import { sendDocument, UPLOADS, type MyJob } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import ActionWindow from "@/features/client-area/ui/action-window";
import { useNotice } from "@/features/client-area/ui/notice";
import { ACCEPTED } from "@/features/jobs/files/file-kinds";
import { sendPieces } from "@/features/jobs/files/send-pieces";

/** Sends a file to the team. It appears in the documents once the team has accepted it. */
export default function SendWindow({ job, onClose }: { job: MyJob; onClose: () => void }) {
  const { t } = useLanguage();
  const { change } = useArea();
  const notify = useNotice();
  const [percent, setPercent] = useState<number>();

  async function send({ name }: Record<string, string>, form: FormData) {
    const upload = await sendPieces(UPLOADS, form.get("file") as File, setPercent);
    const extension = upload.name.slice(upload.name.lastIndexOf("."));
    const title = name.trim() ? name.trim().replace(extension, "") + extension : upload.name;
    change(await sendDocument(job.id, { ...upload, name: title, category: "Other documents" }));
    notify("Thank you. Your Checkpoint team will review the file.");
  }

  return (
    <ActionWindow
      title="Send a document"
      submit="Send"
      onSubmit={send}
      onClose={onClose}
      fields={[
        { name: "file", label: "File (up to 100 MB)", type: "file", accept: ACCEPTED, required: true, single: true },
        { name: "name", label: "Name", placeholder: "Leave empty to keep the file name" },
      ]}
    >
      {percent !== undefined && <p role="status" className="text-sm text-muted-foreground">{t("Sending the file: {n} %", { n: percent })}</p>}
    </ActionWindow>
  );
}
