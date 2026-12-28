import FormDialog, { type FormValues } from "@/components/form-dialog";
import { addSystem, updateSystem } from "@/features/jobs/systems/system-api";
import type { System } from "@/features/jobs/types";

type Props = { jobId: string; system?: System; onSaved: (systems: System[]) => void; onClose: () => void };

/** Adds a system, or changes the one it receives. */
export default function SystemForm({ jobId, system, onSaved, onClose }: Props) {
  async function save({ name, quantity, detail }: FormValues) {
    const input = { name, quantity, detail };
    onSaved(await (system ? updateSystem(jobId, system.id, input) : addSystem(jobId, input)));
  }
  return (
    <FormDialog
      title={system ? "Edit system" : "Add a system"}
      submitLabel="Save system"
      onSubmit={save}
      onClose={onClose}
      fields={[
        { name: "name", label: "Name", value: system?.name, required: true },
        { name: "quantity", label: "Quantity", value: system?.quantity },
        { name: "detail", label: "Details", type: "textarea", value: system?.detail },
      ]}
    />
  );
}
