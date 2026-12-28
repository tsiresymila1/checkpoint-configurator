import { api, json } from "@/api";
import type { System } from "@/features/jobs/types";

export type SystemInput = Omit<System, "id">;

const url = (jobId: string, rest = "") => `/jobs/${jobId}/systems${rest}`;

export const addSystem = (jobId: string, system: SystemInput) => api<System[]>(url(jobId), json(system));
export const updateSystem = (jobId: string, id: string, system: SystemInput) =>
  api<System[]>(url(jobId, `/${id}`), json(system, "PUT"));
export const deleteSystem = (jobId: string, id: string) => api<System[]>(url(jobId, `/${id}`), { method: "DELETE" });
