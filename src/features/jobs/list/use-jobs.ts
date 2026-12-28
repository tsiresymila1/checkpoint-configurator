import { useEffect, useState } from "react";
import { listJobs } from "@/features/jobs/job-api";
import type { JobRow } from "@/features/jobs/types";

const TYPING_PAUSE = 250;

/** One page of the projects, searched on the server. */
export function useJobs(search: string, page: number, size: number) {
  const [jobs, setJobs] = useState<{ items: JobRow[]; total: number }>();
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    const load = () =>
      listJobs(search, page, size).then(
        (answer) => {
          if (!current) return;
          setJobs(answer);
          setError("");
        },
        (reason: Error) => current && setError(reason.message),
      );
    const timer = setTimeout(load, search ? TYPING_PAUSE : 0);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search, page, size]);

  return { jobs, error };
}
