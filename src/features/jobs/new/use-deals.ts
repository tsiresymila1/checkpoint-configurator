import { useEffect, useState } from "react";
import { connectToZoho, findDeals, type Deal } from "@/features/jobs/new/deal-api";

type Query = { search: string; page: number; attempt: number };

/** The deals of Zoho that match the search, one page after the other. */
export function useDeals() {
  const [query, setQuery] = useState<Query>({ search: "", page: 1, attempt: 0 });
  const [deals, setDeals] = useState<Deal[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true; // the answer of an older search is ignored
    const { search, page, attempt } = query;
    async function load() {
      setLoading(true);
      setError("");
      try {
        if (page === 1 && !search) await connectToZoho(attempt > 0);
        const found = await findDeals(search, page);
        if (!current) return;
        setDeals((shown) => (page === 1 ? found.items : [...shown, ...found.items]));
        setMore(found.has_more);
      } catch (reason) {
        if (current) setError((reason as Error).message);
      } finally {
        if (current) setLoading(false);
      }
    }
    void load();
    return () => void (current = false);
  }, [query]);

  return {
    deals,
    more,
    loading,
    error,
    search: (text: string) => setQuery((now) => (now.search === text ? now : { ...now, search: text, page: 1 })),
    loadMore: () => setQuery((now) => ({ ...now, page: now.page + 1 })),
    retry: () => setQuery((now) => ({ search: "", page: 1, attempt: now.attempt + 1 })),
  };
}
