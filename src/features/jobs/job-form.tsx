import { useEffect, useState } from "react";
import FormDialog, { type FormValues } from "@/components/form-dialog";
import type { Field } from "@/components/form-field";
import { listClients, type Client } from "@/features/clients/client-api";
import { createJob, updateJob } from "@/features/jobs/job-api";
import type { Job } from "@/features/jobs/types";

const NEW = "new";

type Props = { job?: Job; onSaved: (job: Job) => void; onClose: () => void };

/** Creates a project, or changes the one it receives. */
export default function JobForm({ job, onSaved, onClose }: Props) {
  const [clients, setClients] = useState<Client[]>();
  const [clientId, setClientId] = useState(job?.client.id ?? "");

  useEffect(() => {
    listClients().then(setClients, () => setClients([]));
  }, []);

  async function save(values: FormValues) {
    const input = {
      client_id: clientId === NEW ? "" : clientId,
      new_client: values.new_client ?? "",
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
      fields={[...clientFields(clients, clientId, setClientId), ...projectFields(job)]}
      submitLabel="Save project"
      onSubmit={save}
      onClose={onClose}
    />
  );
}

/** The client is chosen in the list, or typed when it is a new one. */
function clientFields(clients: Client[], chosen: string, choose: (id: string) => void): Field[] {
  const options = [
    { value: "", label: "Choose a client" },
    { value: NEW, label: "New client..." },
    ...clients.map((client) => ({ value: client.id, label: client.name })),
  ];
  const list: Field = { name: "client_id", label: "Client", type: "select", options, value: chosen, required: true, onChange: choose };
  return chosen === NEW ? [list, { name: "new_client", label: "Name of the new client", required: true }] : [list];
}

function projectFields(job?: Job): Field[] {
  return [
    { name: "deal", label: "Deal number", value: job?.deal, required: true },
    { name: "name", label: "Project name", value: job?.name, required: true },
    { name: "city", label: "City", value: job?.city },
    { name: "delivered_on", label: "Delivered on", type: "date", value: job?.delivered_on },
    { name: "description", label: "Description", type: "textarea", value: job?.description },
  ];
}
