import FormDialog, { type FormValues } from "@/components/form-dialog";
import { publishedField } from "@/features/jobs/files/file-form";
import { sendPieces } from "@/features/jobs/files/send-pieces";
import { saveEvent } from "@/features/jobs/events/event-api";
import type { FormProps } from "@/features/jobs/page/part-panel";
import type { SiteEvent } from "@/features/jobs/types";
import { today } from "@/lib/dates";

/** The same list as `EventKind` in backend/features/jobs/events/schemas.py. */
const KINDS = [
  "Installation",
  "Modification",
  "Adjustment",
  "Racking changed",
  "Racking added",
  "Expansion",
  "Inspection",
  "Repair",
];

export default function EventForm({ jobId, row, onSaved, onClose }: FormProps<SiteEvent> & { jobId: string }) {
  async function save({ happened_on, kind, title, text, published }: FormValues, form: FormData) {
    const file = form.get("photo") as File;
    const photo = file.size ? await sendPieces(`/jobs/${jobId}/files/uploads`, file) : null;
    onSaved(await saveEvent(jobId, row?.id, { happened_on, kind, title, text, photo, published: published === "yes" }));
  }
  return (
    <FormDialog
      title={row ? "Edit change" : "Add a change"}
      submitLabel="Save change"
      onSubmit={save}
      onClose={onClose}
      fields={[
        { name: "title", label: "What changed", value: row?.title, required: true },
        { name: "happened_on", label: "Date", type: "date", value: row?.happened_on ?? today(), required: true },
        {
          name: "kind",
          label: "Kind",
          type: "select",
          value: row?.kind,
          options: KINDS.map((kind) => ({ value: kind, label: kind })),
        },
        {
          name: "photo",
          label: row?.photo ? "New photo (leave empty to keep the current one)" : "Photo of the site",
          type: "file",
          accept: ".jpg,.jpeg,.png,.webp",
          single: true,
        },
        { name: "text", label: "Details", type: "textarea", value: row?.text },
        publishedField(row?.published),
      ]}
    />
  );
}
