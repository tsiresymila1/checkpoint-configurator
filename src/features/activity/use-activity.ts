import { useEffect, useState } from "react";
import { api } from "@/api";

/** `at` is in seconds. */
export type Activity = { id: string; at: number; person: string; what: string };
type Page = { items: Activity[]; total: number };

const TYPING_PAUSE = 250;

/** One page of the activity, searched on the server. */
export function useActivity(search: string, page: number, size: number) {
  const [activity, setActivity] = useState<Page>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    const query = new URLSearchParams({ search, page: String(page), size: String(size) });
    const load = () =>
      api<Page>(`/activity?${query}`).then(
        (answer) => current && (setActivity(answer), setError("")),
        (reason: Error) => current && setError(reason.message),
      );
    const timer = setTimeout(load, search ? TYPING_PAUSE : 0);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search, page, size]);
  return { activity, error };
}
