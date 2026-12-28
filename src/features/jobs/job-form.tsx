import FormDialog from "@/components/form-dialog";
import { updateJob } from "@/features/jobs/job-api";
import { useJobFields } from "@/features/jobs/job-fields";
import type { Job } from "@/features/jobs/types";

type Props = { job: Job; onSaved: (job: Job) => void; onClose: () => void };

/** Changes a project. */
export default function JobForm({ job, onSaved, onClose }: Props) {
  const { fields, toInput } = useJobFields({ ...job, client_id: job.client.id });
  return (
    <FormDialog
      wide
      title="Edit project"
      fields={fields}
      submitLabel="Save project"
      onSubmit={async (values) => onSaved(await updateJob(job.id, toInput(values)))}
      onClose={onClose}
    />
  );
}
