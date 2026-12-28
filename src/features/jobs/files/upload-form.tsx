import { useRef, useState } from "react";
import FormDialog, { type FormValues } from "@/components/form-dialog";
import { sendFile } from "@/features/jobs/files/file-api";
import { ACCEPTED } from "@/features/jobs/files/file-kinds";
import { categoryField, publishedField } from "@/features/jobs/files/file-form";
import type { JobFile } from "@/features/jobs/types";

type Props = { jobId: string; onSaved: (files: JobFile[]) => void; onClose: () => void };

/** Adds one or several files of the same category. */
export default function UploadForm({ jobId, onSaved, onClose }: Props) {
  const [progress, setProgress] = useState("");
  const sent = useRef(new Set<string>()); // after an error, only the missing files are sent again

  async function save({ category, published }: FormValues, form: FormData) {
    for (const file of form.getAll("files") as File[]) {
      const key = `${file.name}/${file.size}/${file.lastModified}`;
      if (sent.current.has(key)) continue;
      const input = { name: file.name, category, published: published === "yes" };
      try {
        onSaved(await sendFile(jobId, file, input, (percent) => setProgress(`Sending ${file.name}: ${percent}%`)));
      } catch (reason) {
        throw new Error(`${file.name} was not added. ${(reason as Error).message}`);
      }
      sent.current.add(key);
    }
  }

  return (
    <FormDialog
      title="Add files"
      submitLabel="Add files"
      progress={progress}
      onSubmit={save}
      onClose={onClose}
      fields={[
        { name: "files", label: "Files (1 GB each at most)", type: "file", accept: ACCEPTED, required: true },
        categoryField(),
        publishedField(),
      ]}
    />
  );
}
