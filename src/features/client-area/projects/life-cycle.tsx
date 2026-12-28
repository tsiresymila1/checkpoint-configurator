import { Check, Lock } from "lucide-react";
import type { MyStage } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { heldBy } from "@/features/client-area/projects/progress";
import type { Payment } from "@/features/jobs/types";
import { cn } from "@/lib/utils";

const LINE =
  "absolute top-9 bottom-0 left-[17px] w-0.5 sm:top-[17px] sm:right-[calc(-50%+1.4rem)] sm:bottom-auto sm:left-[calc(50%+1.4rem)] sm:h-0.5 sm:w-auto";
const DOTS = {
  done: "bg-brand-aqua text-[#06201d]",
  current: "border-2 border-brand-aqua ring-4 ring-brand-aqua/25",
  next: "border-2 border-border text-muted-foreground",
  held: "border-2 border-amber-500 text-amber-700 dark:text-amber-300",
};

type Props = { stages: MyStage[]; payments: Payment[] };

/** The life of the project from left to right: what is finished, where it is now, what comes next. */
export default function LifeCycle({ stages, payments }: Props) {
  const { t } = useLanguage();
  const current = stages.findIndex((stage) => stage.state === "current");
  return (
    <ol aria-label={t("Progress")} className="grid sm:auto-cols-fr sm:grid-flow-col">
      {stages.map((stage, index) => {
        const held = stage.state === "current" && heldBy(stage, payments).length > 0;
        const last = index === stages.length - 1;
        return (
          <li
            key={stage.id}
            aria-current={stage.state === "current" ? "step" : undefined}
            className="relative flex gap-4 pb-6 last:pb-0 sm:block sm:pb-0 sm:text-center"
          >
            {!last && <span aria-hidden className={cn(LINE, stage.state === "done" ? "bg-brand-aqua" : "bg-border")} />}
            <span
              aria-hidden
              className={cn(
                "relative grid size-9 shrink-0 place-items-center rounded-full text-sm font-medium sm:mx-auto",
                DOTS[held ? "held" : stage.state],
              )}
            >
              {stage.state === "done" ? <Check className="size-4" /> : held ? <Lock className="size-4" /> : index + 1}
            </span>
            <span className="block min-w-0 sm:mt-3 sm:px-2">
              <span className={cn("block text-sm leading-snug", stage.state === "next" ? "text-muted-foreground" : "font-medium")}>
                {t(stage.name)}
              </span>
              <When stage={stage} held={held} isNext={index === current + 1} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function When({ stage, held, isNext }: { stage: MyStage; held: boolean; isNext: boolean }) {
  const { t, date } = useLanguage();
  if (stage.state === "current")
    return (
      <b className={cn("mt-0.5 block text-xs font-medium", held ? "text-amber-700 dark:text-amber-300" : "text-brand-aqua-ink")}>
        {t(held ? "Waiting for a payment" : "In progress")}
      </b>
    );
  const text = stage.done_on
    ? t("finished {date}", { date: date(stage.done_on) })
    : isNext
      ? t("Next stage")
      : stage.planned_on
        ? date(stage.planned_on)
        : t("date to come");
  return <span className="mt-0.5 block text-xs text-muted-foreground">{text}</span>;
}
