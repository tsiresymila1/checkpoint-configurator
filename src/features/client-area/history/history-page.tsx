import { useState } from "react";
import { useArea } from "@/features/client-area/area";
import SiteHistory from "@/features/client-area/history/site-history";
import { useLanguage } from "@/features/client-area/language";
import PageHead from "@/features/client-area/ui/page-head";

/** Every site over time. A site is the city where the projects are. */
export default function HistoryPage() {
  const { t } = useLanguage();
  const { jobs, events, files } = useArea();
  const [site, setSite] = useState("");
  const sites = [...new Set(jobs.map((job) => job.city).filter(Boolean))];
  const shown = jobs.filter((job) => !site || job.city === site);
  return (
    <>
      <PageHead title="History of your sites" text="Installations, changes, expansions and drawings, from the newest to the oldest." />
      {sites.length > 1 && (
        <div role="group" aria-label={t("Your sites")} className="mb-4 flex flex-wrap gap-1">
          {["", ...sites].map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={site === name}
              onClick={() => setSite(name)}
              className="h-10 rounded-md px-3 text-sm hover:bg-muted aria-pressed:bg-muted aria-pressed:font-medium"
            >
              {name || t("All sites")}
            </button>
          ))}
        </div>
      )}
      <SiteHistory key={site} jobs={shown} events={events} files={files} />
    </>
  );
}
