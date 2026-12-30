import { useEffect, useState } from "react";
import FormDialog, { type FormValues } from "@/components/form-dialog";
import type { Field } from "@/components/form-field";
import { allAccounts, type Account, type ExternalRole, type PrivateLink } from "@/features/accounts/account-api";
import { ROLE_NAMES } from "@/features/client-area/roles";
import { listClients, type Client } from "@/features/clients/client-api";
import { allJobs } from "@/features/jobs/job-api";
import type { JobRow } from "@/features/jobs/types";

const isClient = (role: ExternalRole) => role === "client_admin" || role === "client_user";
/** An account stays of its kind: a client, a partner, or a user of Wizard Lite. */
const kindOf = (role: ExternalRole) => (isClient(role) ? "client" : role === "lite_user" ? "lite" : "partner");

type Props = {
  /** Missing for an invitation. */
  account?: Account;
  onInvited: (link: PrivateLink) => void;
  onUpdated: (accounts: Account[]) => void;
  onClose: () => void;
};

/** Who the person is, and what they can open. */
export default function AccountForm({ account, onInvited, onUpdated, onClose }: Props) {
  const [role, setRole] = useState<ExternalRole>(account?.role ?? "client_admin");
  const [liteAccess, setLiteAccess] = useState(!!account?.lite_access);
  const [clientId, setClientId] = useState(account?.client_id ?? "");
  const [lists, setLists] = useState<{ clients: Client[]; jobs: JobRow[] }>();
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([listClients(), allJobs()]).then(
      ([clients, jobs]) => setLists({ clients, jobs }),
      (reason: Error) => setError(reason.message),
    );
  }, []);

  async function save(values: FormValues, form: FormData) {
    const access = { name: values.name, role, lite_access: liteAccess, is_active: values.active !== "no", job_ids: form.getAll("jobs") as string[], company: values.company ?? "" };
    const password = values.password || undefined;
    if (account) onUpdated(await allAccounts.update(account.id, { ...access, new_password: password }));
    else onInvited(await allAccounts.invite({ ...access, email: values.email, client_id: clientId || undefined, password }));
  }

  function fields({ clients, jobs }: NonNullable<typeof lists>): Field[] {
    const company = clients.find((client) => client.id === clientId)?.name;
    const shown = isClient(role) ? jobs.filter((job) => job.client === company) : jobs;
    const roles = (Object.keys(ROLE_NAMES) as ExternalRole[]).filter((one) => !account || kindOf(one) === kindOf(account.role));
    const all: (Field | false)[] = [
      { name: "name", label: "Full name", value: account?.name, required: true },
      !account && { name: "email", label: "Email", type: "email", required: true },
      {
        name: "role",
        label: "Role",
        type: "select",
        value: role,
        onChange: (value) => setRole(value as ExternalRole),
        options: roles.map((value) => ({ value, label: ROLE_NAMES[value] })),
      },
      !account && isClient(role) && {
        name: "client_id",
        label: "Company",
        type: "select",
        required: true,
        value: clientId,
        onChange: setClientId,
        options: [{ value: "", label: "Choose a company" }, ...clients.map(({ id, name }) => ({ value: id, label: name }))],
      },
      role !== "lite_user" && { name: "lite_access", label: "Warehouse Wizard Lite access", type: "select", value: liteAccess ? "yes" : "no", onChange: (value) => setLiteAccess(value === "yes"), options: [{ value: "yes", label: "Allowed" }, { value: "no", label: "Not allowed" }] },
      role === "lite_user" && { name: "company", label: "Company", value: account?.company },
      role !== "client_admin" && role !== "lite_user" && {
        name: "jobs",
        label: "Projects they can open",
        type: "checks",
        values: account?.job_ids,
        options: shown.map((job) => ({ value: job.id, label: `${job.deal}, ${job.name}` })),
      },
      {
        name: "password",
        label: account ? "New password" : "Password",
        type: "chosen-password",
        placeholder: account ? "Leave empty to keep the present one" : "Leave empty to send a private link",
      },
      !!account && {
        name: "active",
        label: "Access",
        type: "select",
        value: account.status === "disabled" ? "no" : "yes",
        options: [
          { value: "yes", label: "Can sign in" },
          { value: "no", label: "Disabled" },
        ],
      },
    ];
    return all.filter((field) => field !== false);
  }

  return (
    <FormDialog
      title={account ? `Access of ${account.name}` : "Add a person"}
      description={
        role === "lite_user"
          ? "Opens only Warehouse Wizard Lite, with the person's own projects."
          : role === "client_admin"
          ? "Opens every project of the company, and can invite colleagues."
          : "Opens only the projects chosen below."
      }
      submitLabel={account ? "Save access" : "Create access"}
      fields={lists && fields(lists)}
      onSubmit={save}
      onClose={onClose}
    >
      {error && <p className="form-error" role="alert">{error}</p>}
    </FormDialog>
  );
}
