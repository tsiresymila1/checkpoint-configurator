import { api, json } from "@/api";
import type { Job, JobRow } from "@/features/jobs/types";

export type JobInput = {
  client_id: string;
  new_client: string;
  deal: string;
  name: string;
  description: string;
  city: string;
  picture: string;
  delivered: boolean;
  /** The date is not always known. */
  delivered_on: string | null;
  /** The Zoho deal, for a new project loaded from Zoho. */
  crm_id?: string;
};

export function listJobs(search: string, page: number, size: number) {
  const query = new URLSearchParams({ search, page: String(page), size: String(size) });
  return api<{ items: JobRow[]; total: number }>(`/jobs?${query}`);
}

const LARGEST_PAGE = 100;

/** Every project this person can open, to choose some in a list. */
export async function allJobs() {
  const { items, total } = await listJobs("", 1, LARGEST_PAGE);
  for (let page = 2; items.length < total; page++) items.push(...(await listJobs("", page, LARGEST_PAGE)).items);
  return items;
}

export const readJob = (id: string) => api<Job>(`/jobs/${id}`);
export const createJob = (job: JobInput) => api<Job>("/jobs", json(job));
export const updateJob = (id: string, job: JobInput) => api<Job>(`/jobs/${id}`, json(job, "PUT"));
