import { api, json } from "@/api";
import { sendPieces } from "@/features/jobs/files/send-pieces";
import type { JobFile } from "@/features/jobs/types";

export type FileInput = { name: string; category: string; published: boolean };

const url = (jobId: string, rest = "") => `/jobs/${jobId}/files${rest}`;

export const fileLink = (jobId: string, id: string) => `/api${url(jobId, `/${id}/content`)}`;
export const updateFile = (jobId: string, id: string, file: FileInput) =>
  api<JobFile[]>(url(jobId, `/${id}`), json(file, "PUT"));
export const deleteFile = (jobId: string, id: string) => api<JobFile[]>(url(jobId, `/${id}`), { method: "DELETE" });

/** Sends the file, then adds it to the project. `onProgress` receives a percentage. */
export async function sendFile(jobId: string, file: File, input: FileInput, onProgress: (percent: number) => void) {
  const { upload_id } = await sendPieces(url(jobId, "/uploads"), file, onProgress);
  return api<JobFile[]>(url(jobId), json({ ...input, upload_id }));
}
