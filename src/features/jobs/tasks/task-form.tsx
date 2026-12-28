import { useEffect, useState } from "react";
import FormDialog, { type FormValues } from "@/components/form-dialog";
import type { Field } from "@/components/form-field";
import { useAuth } from "@/features/auth/auth-provider";
import { addTask, listAssignees, updateTask } from "@/features/jobs/tasks/task-api";
import { TASK_STATUS } from "@/features/jobs/tasks/task-status";
import type { Choice, Stage, Task } from "@/features/jobs/types";

type Props = { jobId: string; stages: Stage[]; task?: Task; onSaved: (tasks: Task[]) => void; onClose: () => void };

/** Adds a task, or changes the one it receives. */
export default function TaskForm({ jobId, stages, task, onSaved, onClose }: Props) {
  const me = useAuth().user?.id;
  const [people, setPeople] = useState<Choice[]>();

  useEffect(() => {
    listAssignees(jobId).then(setPeople, () => setPeople([]));
  }, [jobId]);

  async function save(values: FormValues) {
    const input = {
      title: values.title,
      note: values.note,
      status: values.status as Task["status"],
      shared: values.shared === "yes",
      due_on: values.due_on || null,
      stage_id: values.stage_id || null,
      assignee_id: values.assignee_id || null,
    };
    onSaved(await (task ? updateTask(jobId, task.id, input) : addTask(jobId, input)));
  }

  return (
    <FormDialog
      title={task ? "Edit task" : "Add a task"}
      submitLabel="Save task"
      onSubmit={save}
      onClose={onClose}
      fields={people && fields(withAssignee(people, task), stages, task, me)}
    />
  );
}

/** Someone who left the team keeps their task until it is given to somebody else. */
function withAssignee(people: Choice[], task?: Task) {
  const current = task?.assignee;
  return current && !people.some((person) => person.id === current.id) ? [...people, current] : people;
}

const choose = (none: string, choices: Choice[]) => [
  { value: "", label: none },
  ...choices.map((choice) => ({ value: choice.id, label: choice.name })),
];

function fields(people: Choice[], stages: Stage[], task?: Task, me?: string): Field[] {
  const status = Object.entries(TASK_STATUS).map(([value, label]) => ({ value, label }));
  const assignee = task ? task.assignee?.id : me;
  return [
    { name: "title", label: "What has to be done", value: task?.title, required: true },
    { name: "assignee_id", label: "Who does it", type: "select", options: choose("Nobody yet", people), value: assignee },
    { name: "due_on", label: "Due date", type: "date", value: task?.due_on },
    { name: "status", label: "Status", type: "select", options: status, value: task?.status ?? "todo" },
    { name: "stage_id", label: "Stage", type: "select", options: choose("No stage", stages), value: task?.stage_id },
    sharedField(task?.shared),
    { name: "note", label: "Notes (only the team reads them)", type: "textarea", value: task?.note },
  ];
}

const sharedField = (shared = false): Field => ({
  name: "shared",
  label: "Who can see it",
  type: "select",
  options: [
    { value: "no", label: "Only the team" },
    { value: "yes", label: "The client and the partners too" },
  ],
  value: shared ? "yes" : "no",
});
