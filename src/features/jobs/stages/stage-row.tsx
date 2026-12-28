import { useState } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import RowMenu from "@/features/jobs/page/row-menu";
import { deleteStage, moveStage, updateStage } from "@/features/jobs/stages/stage-api";
import StageForm from "@/features/jobs/stages/stage-form";
import { stageDates } from "@/features/jobs/stages/stage-dates";
import type { Stage } from "@/features/jobs/types";
import { cn } from "@/lib/utils";

type Props = {
  jobId: string;
  stage: Stage;
  first: boolean;
  last: boolean;
  busy: boolean;
  run: (change: Promise<Stage[]>) => Promise<void>;
  onChange: (stages: Stage[]) => void;
};

const today = () => new Date().toLocaleDateString("en-CA");

export default function StageRow({ jobId, stage, first, last, busy, run, onChange }: Props) {
  const [open, setOpen] = useState<"edit" | "delete">();
  const { name, detail, planned_on, done_on } = stage;
  const finish = () => run(updateStage(jobId, stage.id, { name, detail, planned_on, done_on: done_on ? null : today() }));
  const remove = () => {
    setOpen(undefined);
    void run(deleteStage(jobId, stage.id));
  };
  const actions = [
    { label: "Edit", onSelect: () => setOpen("edit") },
    !first && { label: "Move up", onSelect: () => run(moveStage(jobId, stage.id, "up")) },
    !last && { label: "Move down", onSelect: () => run(moveStage(jobId, stage.id, "down")) },
    { label: "Delete", onSelect: () => setOpen("delete") },
  ];
  return (
    <li className="flex items-center gap-4 border-b border-border py-3.5">
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", stage.state === "current" && "font-medium")}>{name}</p>
        <p className={cn("mt-0.5 text-xs text-muted-foreground", stage.late && "text-destructive")}>{stageDates(stage)}</p>
        {detail && <p className="mt-1.5 max-w-[60ch] text-sm text-muted-foreground">{detail}</p>}
      </div>
      <Button variant={stage.state === "current" ? "default" : "ghost"} size="sm" disabled={busy} onClick={finish}>
        {done_on ? "Open again" : "Mark finished"}
      </Button>
      <RowMenu label={`Actions for ${name}`} disabled={busy} actions={actions} />
      {open === "edit" && <StageForm jobId={jobId} stage={stage} onSaved={onChange} onClose={() => setOpen(undefined)} />}
      <ConfirmDialog
        open={open === "delete"}
        onOpenChange={() => setOpen(undefined)}
        title="Delete this stage?"
        description={`${name} is removed from the project.`}
        confirmLabel="Delete"
        destructive
        onConfirm={remove}
      />
    </li>
  );
}
