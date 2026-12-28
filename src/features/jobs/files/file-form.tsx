import FormDialog, { type FormValues } from "@/components/form-dialog";
import type { Field } from "@/components/form-field";
import { updateFile } from "@/features/jobs/files/file-api";
import { CATEGORIES } from "@/features/jobs/files/file-kinds";
import type { JobFile } from "@/features/jobs/types";

type Props = { jobId: string; file: JobFile; onSaved: (files: JobFile[]) => void; onClose: () => void };

/** Changes the name, the category or the visibility of a file. */
export default function FileForm({ jobId, file, onSaved, onClose }: Props) {
  async function save({ name, category, published }: FormValues) {
    onSaved(await updateFile(jobId, file.id, { name, category, published: published === "yes" }));
  }
  return (
    <FormDialog
      title="Edit file"
      submitLabel="Save file"
      onSubmit={save}
      onClose={onClose}
      fields={[
        { name: "name", label: "Name", value: file.name, required: true },
        categoryField(file.category),
        publishedField(file.status === "published"),
      ]}
    />
  );
}

export const categoryField = (value = "Other documents"): Field => ({
  name: "category",
  label: "Category",
  type: "select",
  options: CATEGORIES.map((category) => ({ value: category, label: category })),
  value,
});

export const publishedField = (published = false): Field => ({
  name: "published",
  label: "Who can see it",
  type: "select",
  options: [
    { value: "no", label: "Only the team" },
    { value: "yes", label: "The client too" },
  ],
  value: published ? "yes" : "no",
});
