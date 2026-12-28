import { api, json } from "@/api";

/** The usual actions on one part of a project. Each one answers the new list. */
export function partApi<Row extends { id: string }, Input>(part: string) {
  const url = (jobId: string, rest = "") => `/jobs/${jobId}/${part}${rest}`;
  return {
    save: (jobId: string, id: string | undefined, input: Input) =>
      id ? api<Row[]>(url(jobId, `/${id}`), json(input, "PUT")) : api<Row[]>(url(jobId), json(input)),
    remove: (jobId: string, id: string) => api<Row[]>(url(jobId, `/${id}`), { method: "DELETE" }),
  };
}
