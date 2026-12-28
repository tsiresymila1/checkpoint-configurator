import { api, json } from "@/api";
import type { Issue } from "@/features/jobs/types";

const url = (issue: Issue, rest: string) => `/jobs/${issue.job_id}/issues/${issue.id}/${rest}`;

export const issuePhoto = (issue: Issue) => `/api${url(issue, "photo")}`;
export const replyTo = (issue: Issue, text: string) => api<Issue[]>(url(issue, "messages"), json({ text }));
export const setResolved = (issue: Issue, resolved: boolean, text = "") =>
  api<Issue[]>(url(issue, "resolved"), json({ resolved, text }, "PUT"));
