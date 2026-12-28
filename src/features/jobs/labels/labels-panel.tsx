import { useState } from "react";
import FormDialog from "@/components/form-dialog";
import LabelWindow from "@/features/jobs/labels/label-window";
import { partApi } from "@/features/jobs/page/part-api";
import PartPanel, { type FormProps } from "@/features/jobs/page/part-panel";
import type { Job, Label } from "@/features/jobs/types";

const { save, remove } = partApi<Label, Pick<Label, "place" | "tab">>("labels");
const TABS = { documents: "Documents", videos: "Videos", instructions: "Instructions" };

type Props = { job: Job; onChange: (labels: Label[]) => void };

/** The QR codes printed for the site: on a capacity sign, a machine, a repair kit. */
export default function LabelsPanel({ job, onChange }: Props) {
  const [shown, setShown] = useState<Label>();
  const lineOf = (label: Label) => ({
    title: label.place,
    facts: [`Opens ${TABS[label.tab]}`, label.scans === 1 ? "1 scan" : `${label.scans} scans`],
    look: { label: "Print", onClick: () => setShown(label) },
  });
  const form = ({ row, onSaved, onClose }: FormProps<Label>) => (
    <FormDialog
      title={row ? "Edit QR code" : "Add a QR code"}
      submitLabel="Save QR code"
      onClose={onClose}
      onSubmit={async ({ place, tab }) => onSaved(await save(job.id, row?.id, { place, tab: tab as Label["tab"] }))}
      fields={[
        { name: "place", label: "Where is it placed?", value: row?.place, placeholder: "Capacity sign, aisle 4", required: true },
        {
          name: "tab",
          label: "What opens after the sign-in",
          type: "select",
          value: row?.tab ?? "documents",
          options: Object.entries(TABS).map(([value, label]) => ({ value, label })),
        },
      ]}
    />
  );
  return (
    <>
      <PartPanel
        title="QR codes"
        one="a QR code"
        empty="No QR code yet. Print one for a sign or a machine: it opens this project."
        rows={job.labels}
        lineOf={lineOf}
        form={form}
        remove={(label) => remove(job.id, label.id)}
        onChange={onChange}
      />
      {shown && <LabelWindow label={shown} job={job} onClose={() => setShown(undefined)} />}
    </>
  );
}
