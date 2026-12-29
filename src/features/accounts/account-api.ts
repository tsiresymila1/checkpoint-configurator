import { api, json } from "@/api";

/** Someone outside Checkpoint who can sign in. `job_ids` are the projects opened one by one. */
export type Account = {
  id: string;
  name: string;
  email: string;
  role: ExternalRole;
  lite_access: boolean;
  client_id: string | null;
  company: string;
  status: "active" | "invited" | "disabled";
  job_ids: string[];
};
export type ExternalRole = "client_admin" | "client_user" | "supplier" | "subcontractor" | "lite_user";
export type Access = { name: string; role: ExternalRole; lite_access?: boolean; is_active: boolean; job_ids: string[]; /** Of a Wizard Lite account. */ company?: string };
export type Invitation = Access & { email: string; client_id?: string };
export type PrivateLink = { user_id: string; token: string; emailed: boolean; page: string };
/** What an administrator can also do: choose the password. The administrator of a client cannot. */
type WithPassword = { password?: string; new_password?: string };

/** The same actions for Checkpoint, on every account, and for the administrator of a client, on the company. */
const accountsAt = (address: string) => ({
  list: () => api<Account[]>(address),
  invite: (invitation: Invitation & WithPassword) => api<PrivateLink>(address, json(invitation)),
  update: (id: string, access: Access & WithPassword) => api<Account[]>(`${address}/${id}`, json(access, "PUT")),
  newLink: (id: string) => api<PrivateLink>(`${address}/${id}/link`, json({})),
});
export type AccountApi = ReturnType<typeof accountsAt>;

export const allAccounts = accountsAt("/accounts");
/** The administrator sees the client area as this person, then comes back. The page is loaded again as the other person. */
export const openAs = (id: string) => api(`/accounts/${id}/open`, json({})).then(() => window.location.assign("/my"));
export const goBack = () => api("/auth/back", json({})).then(() => window.location.assign("/accounts"));
export const companyAccounts = accountsAt("/my/team");

/** The token is after the #, so it is never written in the logs of a server. */
export const linkAddress = ({ page, token }: PrivateLink) => `${window.location.origin}${page}#${token}`;
