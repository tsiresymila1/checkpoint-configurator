import { api } from "@/api";
import type { Choice, Design } from "@/features/jobs/types";

const url = (jobId: string, rest: string) => `/jobs/${jobId}/designs/${rest}`;

export const designChoices = (jobId: string) => api<Choice[]>(url(jobId, "choices"));
export const attachDesign = (jobId: string, id: string) => api<Design[]>(url(jobId, id), { method: "PUT" });
export const detachDesign = (jobId: string, id: string) => api<Design[]>(url(jobId, id), { method: "DELETE" });
