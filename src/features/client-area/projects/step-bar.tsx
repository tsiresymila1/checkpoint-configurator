import type { MyStage } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";

const COLORS = { done: "bg-brand-aqua", current: "bg-brand-aqua/40", next: "bg-muted" };

/** The progress on one line: one part per stage, then the current stage in words. */
export default function StepBar({ stages }: { stages: MyStage[] }) {
  const { t, date } = useLanguage();
  const index = stages.findIndex((stage) => stage.state === "current");
  const current = stages[index];
  const facts = current && [
    t("stage {n} of {total}", { n: index + 1, total: stages.length }),
    current.planned_on && t("planned {date}", { date: date(current.planned_on) }),
  ];
  return (
    <div>
      <div className="flex gap-1" aria-hidden>
        {stages.map((stage) => (
          <span key={stage.id} className={`h-2 flex-1 rounded-full ${COLORS[stage.state]}`} />
        ))}
      </div>
      <p className="mt-2 text-sm">
        <span className="font-medium">{t(current ? current.name : "All stages are finished")}</span>
        {facts && <span className="text-muted-foreground"> · {facts.filter(Boolean).join(" · ")}</span>}
      </p>
    </div>
  );
}
