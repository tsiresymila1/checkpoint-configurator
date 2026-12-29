import { api, json } from "@/api";
import type { Upload } from "@/features/jobs/files/send-pieces";
import type { SiteEvent, Issue, JobFile, Note, Order, Payment, Stage, System, Task } from "@/features/jobs/types";

export type MyStage = Omit<Stage, "late">;
export type MyTask = Pick<Task, "id" | "title" | "status" | "due_on" | "stage_id">;
export type MyFile = Omit<JobFile, "status" | "added_by"> & { job_id: string };
export type MyOrder = Omit<Order, "supplier" | "supplier_id">;

export type MyJob = {
  id: string;
  deal: string;
  name: string;
  client: string;
  city: string;
  description: string;
  picture: string;
  delivered: boolean;
  /** The date is not always known. */
  delivered_on: string | null;
  /** A supplier who only has an order on this project sees its files, not its progress. */
  by_order: boolean;
  stages: MyStage[];
  systems: System[];
  tasks: MyTask[];
};

/** Everything the client area shows. Every change answers it again. */
export type MyArea = {
  company: string;
  jobs: MyJob[];
  files: MyFile[];
  notes: Note[];
  issues: Issue[];
  payments: Payment[];
  events: SiteEvent[];
  orders: MyOrder[];
};

export type Report = { zone: string; text: string; photo?: Upload; file_id?: string; x?: number; y?: number };

export const UPLOADS = "/my/uploads";
export const readArea = () => api<MyArea>("/my");
export const sendDocument = (jobId: string, file: Upload & { category: string }) =>
  api<MyArea>(`/my/jobs/${jobId}/files`, json(file));
export const reportProblem = (jobId: string, report: Report) => api<MyArea>(`/my/jobs/${jobId}/issues`, json(report));
export const writeMessage = (issueId: string, text: string) => api<MyArea>(`/my/issues/${issueId}/messages`, json({ text }));
export const confirmOrder = (orderId: string) => api<MyArea>(`/my/orders/${orderId}/confirm`, json({}));
export const readMemo = (jobId: string) => api<{ text: string }>(`/my/jobs/${jobId}/memo`);
export const saveMemo = (jobId: string, text: string) => api<{ text: string }>(`/my/jobs/${jobId}/memo`, json({ text }, "PUT"));

export const fileLink = (id: string) => `/api/my/files/${id}/content`;
export const downloadLink = (id: string) => `${fileLink(id)}?download=true`;
export const issuePhoto = (id: string) => `/api/my/issues/${id}/photo`;
export const eventPhoto = (id: string) => `/api/my/events/${id}/photo`;
export const jobPicture = (job: MyJob) => `/job-pictures/${job.picture}.jpg`;
