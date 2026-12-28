import type { Task } from "@/features/jobs/types";

export const TASK_STATUS: Record<Task["status"], string> = { todo: "To do", doing: "In progress", done: "Done" };

/** The button of a task: what it says, and the status it leads to. */
export const NEXT_STATUS: Record<Task["status"], { label: string; status: Task["status"] }> = {
  todo: { label: "Start", status: "doing" },
  doing: { label: "Mark done", status: "done" },
  done: { label: "Open again", status: "todo" },
};
