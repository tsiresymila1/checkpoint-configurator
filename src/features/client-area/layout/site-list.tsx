import { NavLink } from "react-router";
import { useArea } from "@/features/client-area/area";
import { useLanguage } from "@/features/client-area/language";

const SHOWN = 8;

/** The projects, one click away from any page. */
export default function SiteList({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useLanguage();
  const { jobs } = useArea();
  if (!jobs.length) return null;
  return (
    <nav aria-label={t("Your sites")} className="mt-6 border-t border-white/10 pt-4">
      <p className="px-3 pb-2 text-[11px] font-medium tracking-wider uppercase opacity-70">{t("Your sites")}</p>
      <div className="grid gap-0.5">
        {jobs.slice(0, SHOWN).map((job) => (
          <NavLink
            key={job.id}
            to={`/my/projects/${job.id}`}
            onClick={onNavigate}
            className="flex flex-col rounded-lg px-3 py-1.5 text-sm opacity-80 hover:bg-white/7 hover:opacity-100 aria-[current=page]:bg-white/12 aria-[current=page]:opacity-100"
          >
            <span className="truncate">{job.city || job.name}</span>
            {job.city && <span className="truncate text-[11px] opacity-70">{job.name}</span>}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
