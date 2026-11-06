import { api } from "@/api";
import type { FileProfile } from "./analysis-model";

/** Reads one scanned Client Data file on the server and returns its column profile (no cell values). */
export const readProfile = (projectId: string, fileId: string) =>
  api<FileProfile>(
    `/projects/${projectId}/analysis/files/${encodeURIComponent(fileId)}/profile`,
  );
