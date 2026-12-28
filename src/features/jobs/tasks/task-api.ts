import { api, json } from "@/api";
import type { Choice, Task } from "@/features/jobs/types";

export type TaskInput = Pick<Task, "title" | "note" | "status" | "shared" | "due_on" | "stage_id"> & { assignee_id: string | null };

const url = (jobId: string, rest = "") => `/jobs/${jobId}/tasks${rest}`;

export const listAssignees = (jobId: string) => api<Choice[]>(url(jobId, "/assignees"));
export const addTask = (jobId: string, task: TaskInput) => api<Task[]>(url(jobId), json(task));
export const updateTask = (jobId: string, id: string, task: TaskInput) =>
  api<Task[]>(url(jobId, `/${id}`), json(task, "PUT"));
export const deleteTask = (jobId: string, id: string) => api<Task[]>(url(jobId, `/${id}`), { method: "DELETE" });
