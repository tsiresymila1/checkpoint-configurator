import { useEffect, useState } from "react";
import { lite, type Estimate } from "./api";
import { quantities } from "./domain/estimate";
import type { Saved } from "./domain/types";

/** The range of the study, worked out by the server. An older answer never replaces a newer one. */
export function useEstimate(saved: Saved, wanted: boolean) {
  const key = wanted ? JSON.stringify(quantities(saved)) : "",
    [estimate, setEstimate] = useState<Estimate>(),
    [error, setError] = useState("");
  useEffect(() => {
    if (!key) return;
    let here = true;
    const timer = setTimeout(() => lite.estimate(JSON.parse(key)).then((e) => { if (here) (setEstimate(e), setError("")); }, (e: Error) => { if (here) (setEstimate(undefined), setError(e.message)); }), 200);
    return () => { here = false; clearTimeout(timer); };
  }, [key]);
  return { estimate, error };
}
