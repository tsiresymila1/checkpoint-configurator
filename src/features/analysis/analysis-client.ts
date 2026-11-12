import { api, json } from "@/api";
import {
  toReport,
  type AnalysisResult,
  type FileProfile,
  type Report,
  type SourceFile,
} from "./analysis-model";

/** A sample data set kept on the server: a real deal's spreadsheets, analyzed like Client Data. */
export type SampleSet = {
  id: string;
  label: string;
  deal: {
    number?: string;
    name?: string;
    account?: string;
    pipeline?: string;
    stage?: string;
  };
  files: (SourceFile & { selected?: boolean })[];
};

/** The most files one analysis takes (the server refuses more). */
export const MAX_FILES = 8;

export const listSamples = (projectId: string) =>
  api<SampleSet[]>(`/projects/${projectId}/analysis/samples`);

/** Reads one scanned Client Data file on the server and returns its column profile (no cell values). */
export const readProfile = (projectId: string, fileId: string) =>
  api<FileProfile>(
    `/projects/${projectId}/analysis/files/${encodeURIComponent(fileId)}/profile`,
  );

export type AnalysisStatus = {
  enabled: boolean;
  models: {
    value: string;
    label: string;
    connection_id: string;
    connection_name: string;
    model_name: string;
    kind: string;
    default: boolean;
  }[];
};

export const analysisStatus = (projectId: string) =>
  api<AnalysisStatus>(`/projects/${projectId}/analysis/status`);

type ServerRun = {
  id: string;
  prompt: string;
  report: Omit<Report, "blocks"> & { blocks: unknown[] };
  usage: AnalysisResult["usage"];
  files: string[];
  file_ids: string[];
  model: string;
  cached: boolean;
  created_at: number;
};

const fromServer = (data: ServerRun): AnalysisResult => ({
  sample: false,
  report: toReport(data.report),
  files: data.files,
  model: data.model,
  usage: data.usage,
  id: data.id,
  prompt: data.prompt,
  fileIds: data.file_ids,
  createdAt: data.created_at,
  cached: data.cached,
});

/** Plans, queries and writes a report from the chosen files (this can take a few minutes). The
 * same request on the same files is answered from the server's cache, unless `refresh` is set. */
export async function runAnalysis(
  projectId: string,
  prompt: string,
  fileIds: string[],
  model: string,
  refresh = false,
): Promise<AnalysisResult> {
  return fromServer(
    await api<ServerRun>(
      `/projects/${projectId}/analysis/run`,
      json({ prompt, file_ids: fileIds, model: model || null, refresh }),
    ),
  );
}

/** The latest finished analyses of the project, newest first. */
export async function recentRuns(projectId: string): Promise<AnalysisResult[]> {
  const data = await api<ServerRun[]>(`/projects/${projectId}/analysis/runs`);
  return data.map(fromServer);
}
