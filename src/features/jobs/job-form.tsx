import { useEffect, useState } from "react";
import FormDialog, { type FormValues } from "@/components/form-dialog";
import type { Field } from "@/components/form-field";
import { listClients, type Client } from "@/features/clients/client-api";
import { createJob, updateJob } from "@/features/jobs/job-api";
import type { Job } from "@/features/jobs/types";

type Props = { job?: Job; onSaved: (job: Job) => void; onClose: () => void };

/** Creates a project, or changes the one it receives. */
export default function JobForm({ job, onSaved, onClose }: Props) {
  const [clients, setClients] = useState<Client[]>();

  useEffect(() => {
    listClients().then(setClients, () => setClients([]));
  }, []);

  async function save(values: FormValues) {
    const input = {
      client_id: values.client_id,
      deal: values.deal,
      name: values.name,
      city: values.city,
      description: values.description,
      delivered_on: values.delivered_on || null,
    };
    onSaved(await (job ? updateJob(job.id, input) : createJob(input)));
  }

  if (!clients) return null;
  return (
    <FormDialog
      title={job ? "Edit project" : "New project"}
      fields={fields(clients, job)}
      submitLabel="Save project"
      onSubmit={save}
      onClose={onClose}
    />
  );
}

function fields(clients: Client[], job?: Job): Field[] {
  const options = clients.map((client) => ({ value: client.id, label: client.name }));
  return [
    { name: "client_id", label: "Client", type: "select", options, value: job?.client.id ?? options[0]?.value, required: true },
    { name: "deal", label: "Deal number", value: job?.deal, required: true },
    { name: "name", label: "Project name", value: job?.name, required: true },
    { name: "city", label: "City", value: job?.city },
    { name: "delivered_on", label: "Delivered on", type: "date", value: job?.delivered_on },
    { name: "description", label: "Description", type: "textarea", value: job?.description },
  ];
}
