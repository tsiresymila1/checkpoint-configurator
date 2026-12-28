import { api } from "@/api";
import type { JobFile, Stage, System } from "@/features/jobs/types";

export type MyStage = Omit<Stage, "late">;
export type MyFile = Omit<JobFile, "status" | "added_by"> & { job_id: string; job_name: string };

export type MyJobRow = {
  id: string;
  deal: string;
  name: string;
  city: string;
  delivered_on: string | null;
  stages: MyStage[];
};

export type MyJob = MyJobRow & { description: string; systems: System[]; files: MyFile[] };

/** Everything the home page and the lists show. */
export type MyArea = { company: string; jobs: MyJobRow[]; files: MyFile[] };

export const readArea = () => api<MyArea>("/my");
export const readMyJob = (id: string) => api<MyJob>(`/my/jobs/${id}`);
export const myFileLink = (id: string) => `/api/my/files/${id}/content`;
