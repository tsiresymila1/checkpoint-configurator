import { api } from "@/api";
import type { Choice } from "@/features/jobs/types";

const url = (jobId: string, rest: string) => `/jobs/${jobId}/team/${rest}`;

export const teamChoices = (jobId: string) => api<Choice[]>(url(jobId, "choices"));
export const addPerson = (jobId: string, id: string) => api<Choice[]>(url(jobId, id), { method: "PUT" });
export const removePerson = (jobId: string, id: string) => api<Choice[]>(url(jobId, id), { method: "DELETE" });
