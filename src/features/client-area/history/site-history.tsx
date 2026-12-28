import { Eye } from "lucide-react";
import type { MyFile, MyJob } from "@/features/client-area/client-api";
import { historyOf, type Line } from "@/features/client-area/history/lines";
import Timelapse from "@/features/client-area/history/timelapse";
import { useLanguage } from "@/features/client-area/language";
import Card, { Empty } from "@/features/client-area/ui/card";
import Tag from "@/features/client-area/ui/tag";
import type { SiteEvent } from "@/features/jobs/types";

type Props = { jobs: MyJob[]; events: SiteEvent[]; files: MyFile[] };

/** The photos of the site through time, then every change by year. */
export default function SiteHistory({ jobs, events, files }: Props) {
  const lines = historyOf(jobs, events, files);
  const photos = lines.filter((line) => line.photo).reverse();
  const years = [...new Set(lines.map((line) => line.day.slice(0, 4)))];
  if (!lines.length)
    return <Empty title="No history yet" text="Installations, modifications, expansions and new drawings of the site will appear here." />;
  const moving = photos.length > 1;
  return (
    <div className={moving ? "grid items-start gap-6 *:min-w-0 xl:grid-cols-[1.1fr_1fr]" : ""}>
      {moving && (
        <Card title="The site over time">
          <Timelapse photos={photos} />
        </Card>
      )}
      <Card title="What changed">
        {years.map((year) => (
          <section key={year} className="mb-6 last:mb-0">
            <h3 className="mb-3 font-semibold text-muted-foreground">{year}</h3>
            <ol className="border-l-2 border-border pl-5">
              {lines.filter((line) => line.day.startsWith(year)).map((line) => (
                <Change key={line.key} line={line} withJob={jobs.length > 1} withPhoto={!moving} />
              ))}
            </ol>
          </section>
        ))}
      </Card>
    </div>
  );
}

function Change({ line, withJob, withPhoto }: { line: Line; withJob: boolean; withPhoto: boolean }) {
  const { t, date } = useLanguage();
  return (
    <li className="relative pb-5 last:pb-0">
      <span
        aria-hidden
        className={`absolute top-1.5 -left-[27px] size-3 rounded-full ${line.event ? "bg-brand-aqua" : "border-2 border-border bg-card"}`}
      />
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {date(line.day)} <Tag tone={line.event ? "ok" : "off"}>{t(line.kind)}</Tag>
      </p>
      <p className="mt-1 font-medium break-words">{t(line.title)}</p>
      {withJob && <p className="text-sm text-muted-foreground">{line.job.name}</p>}
      {line.text && <p className="mt-1 max-w-[65ch] text-sm whitespace-pre-line">{line.text}</p>}
      {withPhoto && line.photo && (
        <a href={line.photo} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-sm text-brand-aqua-ink! hover:underline">
          <Eye aria-hidden className="size-4" /> {t("See the photo")}
        </a>
      )}
    </li>
  );
}
