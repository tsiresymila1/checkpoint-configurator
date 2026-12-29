import { useEffect, useState } from "react";
import type { FormValues } from "@/components/form-dialog";
import type { Field } from "@/components/form-field";
import { listClients, type Client } from "@/features/clients/client-api";
import type { JobInput } from "@/features/jobs/job-api";

const NEW = "new";

/** What the form starts from: a project to change, or a deal of Zoho. */
export type JobStart = Partial<Omit<JobInput, "crm_id">>;

/** The fields of a project. The client is chosen in the list, or typed when it is a new one. */
export function useJobFields(start: JobStart) {
  const [clients, setClients] = useState<Client[]>();
  const [chosen, setChosen] = useState<string>();
  useEffect(() => {
    listClients().then(setClients, () => setClients([]));
  }, []);

  const clientId = chosen ?? firstClient(start, clients);
  return {
    fields: clients && [...clientFields(clients, clientId, start.new_client, setChosen), ...projectFields(start)],
    forgetClient: () => setChosen(undefined),
    toInput: (values: FormValues): JobInput => ({
      client_id: clientId === NEW ? "" : clientId,
      new_client: values.new_client ?? "",
      deal: values.deal,
      name: values.name,
      city: values.city,
      picture: values.picture,
      description: values.description,
      delivered: values.delivered === DELIVERED,
      delivered_on: values.delivered_on || null,
    }),
  };
}

/** A company of Zoho that is already a client is recognised by its name. */
function firstClient({ client_id, new_client }: JobStart, clients: Client[] = []) {
  if (client_id || !new_client) return client_id ?? "";
  const known = clients.find((client) => client.name.toLowerCase() === new_client.toLowerCase());
  return known?.id ?? NEW;
}

function clientFields(clients: Client[], value: string, newName: string | undefined, onChange: (id: string) => void): Field[] {
  const options = [
    { value: "", label: "Choose a client" },
    { value: NEW, label: "New client..." },
    ...clients.map((client) => ({ value: client.id, label: client.name })),
  ];
  const list: Field = { name: "client_id", label: "Client", type: "select", options, value, required: true, onChange };
  return value === NEW ? [list, { name: "new_client", label: "Name of the new client", value: newName, required: true }] : [list];
}

const DELIVERED = "delivered";
const STATES = [
  { value: "", label: "In progress" },
  { value: DELIVERED, label: "Delivered" },
];

/** The files of public/job-pictures. */
const PICTURES = [
  { value: "racking", label: "Pallet racking" },
  { value: "mobile", label: "Mobile racking" },
  { value: "shuttle", label: "Pallet shuttle" },
  { value: "asrs", label: "Automated storage (AS/RS)" },
  { value: "vlm", label: "Vertical lift module" },
  { value: "conveyor", label: "Conveyor" },
];

const projectFields = (start: JobStart): Field[] => [
  { name: "deal", label: "Deal number", value: start.deal, required: true },
  { name: "name", label: "Project name", value: start.name, required: true },
  { name: "city", label: "City", value: start.city },
  { name: "delivered", label: "State", type: "select", options: STATES, value: start.delivered ? DELIVERED : "" },
  { name: "delivered_on", label: "Delivered on, if known", type: "date", value: start.delivered_on },
  { name: "picture", label: "Picture for the client", type: "select", options: PICTURES, value: start.picture },
  { name: "description", label: "Description", type: "textarea", value: start.description },
];
