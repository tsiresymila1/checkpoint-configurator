import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import Panel, { Empty } from "@/features/jobs/page/panel";
import TaskForm from "@/features/jobs/tasks/task-form";
import TaskRow from "@/features/jobs/tasks/task-row";
import type { Stage, Task } from "@/features/jobs/types";
import { useAction } from "@/features/jobs/use-action";

type Props = { jobId: string; tasks: Task[]; stages: Stage[]; onChange: (tasks: Task[]) => void };

/** The work of the team. A client only sees the tasks shown to them. */
export default function TasksPanel({ jobId, tasks, stages, onChange }: Props) {
  const [adding, setAdding] = useState(false);
  const { busy, error, run } = useAction(onChange);
  const add = (
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAdding(true)}>
      <Plus /> Add a task
    </Button>
  );
  return (
    <Panel title="Tasks" action={add} error={error}>
      {!tasks.length && <Empty>No task yet. The client only sees the tasks you choose to show.</Empty>}
      <ul>
        {tasks.map((task) => (
          <TaskRow key={task.id} jobId={jobId} task={task} stages={stages} busy={busy} run={run} onChange={onChange} />
        ))}
      </ul>
      {adding && <TaskForm jobId={jobId} stages={stages} onSaved={onChange} onClose={() => setAdding(false)} />}
    </Panel>
  );
}
