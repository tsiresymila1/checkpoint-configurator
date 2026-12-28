import { api, json } from "@/api";
import type { JobFile } from "@/features/jobs/types";

export type FileInput = { name: string; category: string; published: boolean };

const PIECE = 8 * 1024 * 1024;
const url = (jobId: string, rest = "") => `/jobs/${jobId}/files${rest}`;

export const fileLink = (jobId: string, id: string) => `/api${url(jobId, `/${id}/content`)}`;
export const updateFile = (jobId: string, id: string, file: FileInput) =>
  api<JobFile[]>(url(jobId, `/${id}`), json(file, "PUT"));
export const deleteFile = (jobId: string, id: string) => api<JobFile[]>(url(jobId, `/${id}`), { method: "DELETE" });

/** Sends the file in pieces, then adds it to the project. `onProgress` receives a percentage. */
export async function sendFile(jobId: string, file: File, input: FileInput, onProgress: (percent: number) => void) {
  const uploadId = crypto.randomUUID().replaceAll("-", "");
  for (let offset = 0; offset < file.size; offset += PIECE) {
    onProgress(Math.round((100 * offset) / file.size));
    await api(url(jobId, `/uploads/${uploadId}?offset=${offset}`), {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: file.slice(offset, offset + PIECE),
    });
  }
  return api<JobFile[]>(url(jobId), json({ ...input, upload_id: uploadId }));
}
