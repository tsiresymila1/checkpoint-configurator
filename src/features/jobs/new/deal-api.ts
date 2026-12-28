import { api } from "@/api";

/** A deal of Zoho CRM. */
export type Deal = {
  id: string;
  name: string;
  account_name: string;
  deal_number: string;
  stage: string;
};

type Connection = { deals?: boolean; error?: string };

/** Fails with a sentence that says what to do when Zoho is not connected. */
export async function connectToZoho(fresh: boolean) {
  const { deals, error } = await api<Connection>(`/projects/sources/zoho/capabilities?fresh=${fresh}`);
  if (!deals) throw new Error(error ?? "Zoho is connected, but its deals cannot be read. Check the Connections page.");
}

export const findDeals = (search: string, page: number) =>
  api<{ items: Deal[]; has_more: boolean }>(`/projects/sources/zoho/deals?${new URLSearchParams({ search, page: String(page) })}`);
