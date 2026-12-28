import { Check } from "lucide-react";
import type { Stage } from "@/features/jobs/types";
import { cn } from "@/lib/utils";

const DOT = {
  done: "bg-[#258f89] text-white",
  current: "border-2 border-[#258f89] bg-background",
  next: "border border-input bg-background",
};

type Props = { stages: Omit<Stage, "late">[]; label?: string };

/** The whole life of the project on one line. */
export default function StageTrack({ stages, label = "Progress" }: Props) {
  if (!stages.length) return null;
  return (
    <ol className="flex overflow-x-auto pb-1" aria-label={label}>
      {stages.map((stage) => (
        <li key={stage.id} className="min-w-32 flex-1" aria-current={stage.state === "current" ? "step" : undefined}>
          <div className="flex items-center">
            <span className={cn("grid size-6 shrink-0 place-items-center rounded-full", DOT[stage.state])}>
              {stage.state === "done" && <Check size={14} aria-hidden />}
            </span>
            <span className={cn("h-0.5 flex-1", stage.state === "done" ? "bg-[#258f89]" : "bg-border")} />
          </div>
          <p className={cn("mt-2 pr-4 text-sm", stage.state === "current" ? "font-medium" : "text-muted-foreground")}>
            {stage.name}
          </p>
        </li>
      ))}
    </ol>
  );
}
