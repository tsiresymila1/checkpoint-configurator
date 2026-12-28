import { ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import type { MyJobRow } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import Track from "@/features/client-area/projects/track";

export default function ProjectCard({ job }: { job: MyJobRow }) {
  const { t, date } = useLanguage();
  const facts = [job.deal, job.city, job.delivered_on && t("Delivered {date}", { date: date(job.delivered_on) })];
  return (
    <li className="border-b border-border py-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h3 className="m-0 font-heading text-lg font-semibold">{job.name}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{facts.filter(Boolean).join(" · ")}</p>
        </div>
        <Button asChild className="text-primary-foreground!">
          <Link to={`/my/projects/${job.id}`} aria-label={`${t("Open the project")}: ${job.name}`}>
            {t("Open the project")} <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>
      <Track stages={job.stages} />
    </li>
  );
}
