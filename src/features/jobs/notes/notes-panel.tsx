import FormDialog from "@/components/form-dialog";
import { publishedField } from "@/features/jobs/files/file-form";
import { partApi } from "@/features/jobs/page/part-api";
import PartPanel, { type FormProps } from "@/features/jobs/page/part-panel";
import type { Note } from "@/features/jobs/types";
import { showDate } from "@/lib/dates";

type NoteInput = Pick<Note, "title" | "text" | "important"> & { published: boolean };
const { save, remove } = partApi<Note, NoteInput>("notes");

type Props = { jobId: string; notes: Note[]; onChange: (notes: Note[]) => void };

/** The instructions for the client: precautions, how to use the equipment. */
export default function NotesPanel({ jobId, notes, onChange }: Props) {
  const lineOf = ({ id, title, text, important, published_on }: Note) => ({
    title,
    text,
    facts: [important && "Important", published_on ? `Published ${showDate(published_on)}` : "Hidden from the client"],
    action: {
      label: published_on ? "Hide" : "Publish",
      change: () => save(jobId, id, { title, text, important, published: !published_on }),
    },
  });
  const form = ({ row, onSaved, onClose }: FormProps<Note>) => (
    <FormDialog
      title={row ? "Edit instruction" : "Add an instruction"}
      submitLabel="Save instruction"
      onClose={onClose}
      onSubmit={async ({ title, text, important, published }) =>
        onSaved(await save(jobId, row?.id, { title, text, important: important === "yes", published: published === "yes" }))
      }
      fields={[
        { name: "title", label: "Title", value: row?.title, required: true },
        { name: "text", label: "Instruction", type: "textarea", value: row?.text, required: true },
        {
          name: "important",
          label: "Importance",
          type: "select",
          value: row?.important ? "yes" : "no",
          options: [
            { value: "no", label: "Normal" },
            { value: "yes", label: "Important: shown first" },
          ],
        },
        publishedField(Boolean(row?.published_on)),
      ]}
    />
  );
  return (
    <PartPanel
      title="Instructions"
      one="an instruction"
      empty="No instruction yet. The client reads them once they are published."
      rows={notes}
      lineOf={lineOf}
      form={form}
      remove={(note) => remove(jobId, note.id)}
      onChange={onChange}
    />
  );
}
