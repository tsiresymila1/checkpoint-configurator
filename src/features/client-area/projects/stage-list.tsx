import type { MyStage } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { Empty } from "@/features/jobs/page/panel";
import { cn } from "@/lib/utils";

/** The stages with their dates. */
export default function StageList({ stages }: { stages: MyStage[] }) {
  const { t, date } = useLanguage();
  const when = ({ done_on, planned_on }: MyStage) =>
    done_on
      ? t("Finished {date}", { date: date(done_on) })
      : planned_on
        ? t("Planned {date}", { date: date(planned_on) })
        : t("Date to come");
  if (!stages.length) return <Empty>{t("The stages will appear here.")}</Empty>;
  return (
    <ol>
      {stages.map((stage) => (
        <li key={stage.id} className="border-b border-border py-3.5">
          <p className={cn("text-sm", stage.state === "current" && "font-medium")}>{t(stage.name)}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{when(stage)}</p>
          {stage.detail && <p className="mt-1.5 text-sm text-muted-foreground">{stage.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
