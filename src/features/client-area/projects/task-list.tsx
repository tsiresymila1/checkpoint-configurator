import { Circle, CircleCheck, CircleDot } from "lucide-react";
import type { MyTask } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { cn } from "@/lib/utils";

const STATUS = {
  todo: { label: "To do", icon: Circle, color: "text-muted-foreground" },
  doing: { label: "In progress", icon: CircleDot, color: "text-brand-aqua-ink" },
  done: { label: "Done", icon: CircleCheck, color: "text-brand-aqua-ink" },
};

/** The tasks that the team chose to show. */
export default function TaskList({ tasks }: { tasks: MyTask[] }) {
  const { t, date } = useLanguage();
  const open = (task: MyTask) => Number(task.status === "done");
  return (
    <ul>
      {[...tasks].sort((a, b) => open(a) - open(b)).map((task) => {
        const { label, icon: Icon, color } = STATUS[task.status];
        const due = task.status !== "done" && task.due_on && t("planned {date}", { date: date(task.due_on) });
        return (
          <li key={task.id} className="flex items-start gap-3 border-t border-border py-3 first:border-t-0 first:pt-0 last:pb-0">
            <Icon aria-hidden className={cn("mt-0.5 size-5", color)} />
            <span className="min-w-0">
              <span className={cn("block font-medium break-words", task.status === "done" && "text-muted-foreground")}>{task.title}</span>
              <span className="text-xs text-muted-foreground">{[t(label), due].filter(Boolean).join(" · ")}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
