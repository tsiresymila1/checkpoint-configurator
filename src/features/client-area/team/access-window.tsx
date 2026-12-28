import { useState } from "react";
import type { Field } from "@/components/form-field";
import { companyAccounts, type Account, type ExternalRole, type PrivateLink } from "@/features/accounts/account-api";
import { useArea } from "@/features/client-area/area";
import ActionWindow from "@/features/client-area/ui/action-window";

type Props = {
  /** Missing for an invitation. */
  person?: Account;
  onInvited: (link: PrivateLink) => void;
  onUpdated: (people: Account[]) => void;
  onClose: () => void;
};

/** Who the person is, and what they can open. */
export default function AccessWindow({ person, onInvited, onUpdated, onClose }: Props) {
  const { jobs } = useArea();
  const [role, setRole] = useState<ExternalRole>(person?.role ?? "client_user");

  async function send(values: Record<string, string>, form: FormData) {
    const access = { name: values.name, role, is_active: values.active !== "no", job_ids: form.getAll("jobs") as string[] };
    if (person) onUpdated(await companyAccounts.update(person.id, access));
    else onInvited(await companyAccounts.invite({ ...access, email: values.email }));
  }

  const fields: (Field | false)[] = [
    { name: "name", label: "Full name", value: person?.name, required: true },
    !person && { name: "email", label: "Email", type: "email", required: true },
    {
      name: "role",
      label: "Role",
      type: "select",
      value: role,
      onChange: (value) => setRole(value as ExternalRole),
      options: [
        { value: "client_user", label: "Client user" },
        { value: "client_admin", label: "Client administrator" },
      ],
    },
    role === "client_user" && {
      name: "jobs",
      label: "Projects they can open",
      type: "checks",
      values: person?.job_ids,
      options: jobs.map((job) => ({ value: job.id, label: [job.name, job.city].filter(Boolean).join(", ") })),
    },
    !!person && {
      name: "active",
      label: "Access",
      type: "select",
      value: person.status === "disabled" ? "no" : "yes",
      options: [
        { value: "yes", label: "Can sign in" },
        { value: "no", label: "Disabled" },
      ],
    },
  ];
  return (
    <ActionWindow
      title={person?.name ?? "Invite a colleague"}
      submit={person ? "Save changes" : "Create access"}
      fields={fields.filter((field) => field !== false)}
      onSubmit={send}
      onClose={onClose}
    />
  );
}
