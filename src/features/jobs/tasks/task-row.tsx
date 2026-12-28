import { useState } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import RowMenu from "@/features/jobs/page/row-menu";
import { deleteTask, updateTask } from "@/features/jobs/tasks/task-api";
import TaskForm from "@/features/jobs/tasks/task-form";
import { NEXT_STATUS, TASK_STATUS } from "@/features/jobs/tasks/task-status";
import type { Stage, Task } from "@/features/jobs/types";
import { showDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

type Props = {
  jobId: string;
  task: Task;
  stages: Stage[];
  busy: boolean;
  run: (change: Promise<Task[]>) => Promise<void>;
  onChange: (tasks: Task[]) => void;
};

export default function TaskRow({ jobId, task, stages, busy, run, onChange }: Props) {
  const [open, setOpen] = useState<"edit" | "delete">();
  const close = () => setOpen(undefined);
  const next = NEXT_STATUS[task.status];
  const { title, note, shared, due_on, assignee } = task;
  const stage = stages.find((item) => item.id === task.stage_id);
  const advance = () =>
    run(updateTask(jobId, task.id, { title, note, shared, due_on, stage_id: stage?.id ?? null, assignee_id: assignee?.id ?? null, status: next.status }));
  const remove = () => {
    close();
    void run(deleteTask(jobId, task.id));
  };
  const actions = [
    { label: "Edit", onSelect: () => setOpen("edit") },
    { label: "Delete", onSelect: () => setOpen("delete") },
  ];
  return (
    <li className="flex items-center gap-4 border-b border-border py-3.5">
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", task.status === "done" && "text-muted-foreground line-through")}>{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {[TASK_STATUS[task.status], assignee?.name ?? "Nobody yet", stage?.name, shared && "Shown to the client"].filter(Boolean).join(" · ")}
          {due_on && <DueDate day={due_on} late={task.late} />}
        </p>
        {note && <p className="mt-1.5 max-w-[60ch] whitespace-pre-line text-sm text-muted-foreground">{note}</p>}
      </div>
      <Button variant="ghost" size="sm" disabled={busy} onClick={advance}>
        {next.label}
      </Button>
      <RowMenu label={`Actions for ${title}`} disabled={busy} actions={actions} />
      {open === "edit" && <TaskForm jobId={jobId} stages={stages} task={task} onSaved={onChange} onClose={close} />}
      <ConfirmDialog
        open={open === "delete"}
        onOpenChange={close}
        title="Delete this task?"
        description={`${title} is removed from the project.`}
        confirmLabel="Delete"
        destructive
        onConfirm={remove}
      />
    </li>
  );
}

const DueDate = ({ day, late }: { day: string; late: boolean }) => (
  <span className={cn(late && "text-destructive")}>
    {" · "}
    {late ? "Late, due" : "Due"} {showDate(day)}
  </span>
);
