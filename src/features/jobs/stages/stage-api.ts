import { api, json } from "@/api";
import type { Stage } from "@/features/jobs/types";

export type StageInput = Pick<Stage, "name" | "detail" | "planned_on" | "done_on">;

const url = (jobId: string, rest = "") => `/jobs/${jobId}/stages${rest}`;

/** Every change answers the whole list, in order and with its states. */
export const addStandardStages = (jobId: string) => api<Stage[]>(url(jobId, "/standard"), json({}));
export const addStage = (jobId: string, stage: StageInput) => api<Stage[]>(url(jobId), json(stage));
export const updateStage = (jobId: string, id: string, stage: StageInput) =>
  api<Stage[]>(url(jobId, `/${id}`), json(stage, "PUT"));
export const moveStage = (jobId: string, id: string, direction: "up" | "down") =>
  api<Stage[]>(url(jobId, `/${id}/move`), json({ direction }));
export const deleteStage = (jobId: string, id: string) => api<Stage[]>(url(jobId, `/${id}`), { method: "DELETE" });
