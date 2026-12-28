import FormDialog, { type FormValues } from "@/components/form-dialog";
import { addStage, updateStage } from "@/features/jobs/stages/stage-api";
import type { Stage } from "@/features/jobs/types";

type Props = { jobId: string; stage?: Stage; onSaved: (stages: Stage[]) => void; onClose: () => void };

/** Adds a stage, or changes the one it receives. */
export default function StageForm({ jobId, stage, onSaved, onClose }: Props) {
  async function save(values: FormValues) {
    const input = {
      name: values.name,
      detail: values.detail,
      planned_on: values.planned_on || null,
      done_on: values.done_on || null,
    };
    onSaved(await (stage ? updateStage(jobId, stage.id, input) : addStage(jobId, input)));
  }
  return (
    <FormDialog
      title={stage ? "Edit stage" : "Add a stage"}
      submitLabel="Save stage"
      onSubmit={save}
      onClose={onClose}
      fields={[
        { name: "name", label: "Name", value: stage?.name, required: true },
        { name: "planned_on", label: "Planned date", type: "date", value: stage?.planned_on },
        { name: "done_on", label: "Finished on (empty while it is not finished)", type: "date", value: stage?.done_on },
        { name: "detail", label: "What happens during this stage", type: "textarea", value: stage?.detail },
      ]}
    />
  );
}
