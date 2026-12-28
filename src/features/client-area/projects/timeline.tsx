import { Check, Lock } from "lucide-react";
import type { MyStage, MyTask } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { heldBy } from "@/features/client-area/projects/progress";
import type { Payment } from "@/features/jobs/types";
import { cn } from "@/lib/utils";

const DOTS = {
  done: "bg-brand-aqua text-[#06201d]",
  current: "border-2 border-brand-aqua bg-card",
  next: "border-2 border-border bg-card",
};

type Props = { stages: MyStage[]; payments: Payment[]; tasks: MyTask[] };

/** The stages from top to bottom, with their dates, their tasks and the payments they wait for. */
export default function Timeline({ stages, payments, tasks }: Props) {
  return (
    <ol>
      {stages.map((stage) => (
        <li
          key={stage.id}
          aria-current={stage.state === "current" ? "step" : undefined}
          className="group relative flex gap-4 pb-5 last:pb-0"
        >
          <span
            aria-hidden
            className={cn(
              "absolute top-6 bottom-0 left-[11px] w-0.5 group-last:hidden",
              stage.state === "done" ? "bg-brand-aqua" : "bg-border",
            )}
          />
          <span aria-hidden className={cn("relative grid size-6 shrink-0 place-items-center rounded-full", DOTS[stage.state])}>
            {stage.state === "done" && <Check className="size-3.5" />}
          </span>
          <Details stage={stage} held={heldBy(stage, payments)} tasks={tasks.filter((task) => task.stage_id === stage.id)} />
        </li>
      ))}
    </ol>
  );
}

function Details({ stage, held, tasks }: { stage: MyStage; held: Payment[]; tasks: MyTask[] }) {
  const { t, date, money } = useLanguage();
  const when = stage.done_on
    ? t("finished {date}", { date: date(stage.done_on) })
    : stage.planned_on
      ? t("planned {date}", { date: date(stage.planned_on) })
      : t("date to come");
  return (
    <div className="min-w-0">
      <p className={stage.state === "next" ? "text-muted-foreground" : "font-medium"}>{t(stage.name)}</p>
      <p className="text-xs text-muted-foreground">{when}</p>
      {stage.detail && <p className="mt-1 max-w-[60ch] text-sm">{stage.detail}</p>}
      {tasks.length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          {t("Tasks finished: {n} of {total}", { n: tasks.filter((task) => task.status === "done").length, total: tasks.length })}
        </p>
      )}
      {held.map((payment) => (
        <p key={payment.id} className="mt-1 flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-300">
          <Lock aria-hidden className="mt-0.5 size-4" />
          {t("Waits for the payment “{name}” ({amount}), due {date}", {
            name: t(payment.label),
            amount: money(payment.cents),
            date: date(payment.due_on),
          })}
        </p>
      ))}
    </div>
  );
}
