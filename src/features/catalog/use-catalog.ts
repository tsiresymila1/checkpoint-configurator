import { useCallback, useEffect, useState } from "react";
import { api } from "@/api";
import type { Catalog } from "./types";

/** The categories and the products. A manager's list (`drafts`) includes the products not published yet. */
export function useCatalog(drafts = false) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setError("");
    try {
      setCatalog(await api<Catalog>(`/catalog${drafts ? "?drafts=true" : ""}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [drafts]);
  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);
  return { catalog, error, loading, reload: load };
}
