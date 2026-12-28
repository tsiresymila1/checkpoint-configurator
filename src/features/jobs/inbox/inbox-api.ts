import { api } from "@/api";
import type { Issue, JobFile } from "@/features/jobs/types";

/** What waits for the team on one project. */
export type InboxJob = { id: string; deal: string; name: string; client: string; issues: Issue[]; files: JobFile[] };

export const readInbox = () => api<InboxJob[]>("/jobs/inbox");
export const countOf = (jobs: InboxJob[]) => jobs.reduce((sum, job) => sum + job.issues.length + job.files.length, 0);
