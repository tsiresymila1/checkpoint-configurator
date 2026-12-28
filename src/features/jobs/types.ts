import type { Client } from "@/features/clients/client-api";

/** A job is one contract with a client. On screen it is called a project. */
export type Job = {
  id: string;
  deal: string;
  name: string;
  description: string;
  city: string;
  delivered_on: string | null;
  client: Client;
  stages: Stage[];
  systems: System[];
  designs: Design[];
  team: Choice[];
  tasks: Task[];
  files: JobFile[];
};

export type JobRow = {
  id: string;
  deal: string;
  name: string;
  city: string;
  client: string;
  current_stage: string;
  stages_done: number;
  stages: number;
  late: boolean;
};

export type Stage = {
  id: string;
  name: string;
  detail: string;
  planned_on: string | null;
  done_on: string | null;
  state: "done" | "current" | "next";
  late: boolean;
};

/** Internal work of the team. */
export type Task = {
  id: string;
  title: string;
  note: string;
  status: "todo" | "doing" | "done";
  due_on: string | null;
  stage_id: string | null;
  assignee: Choice | null;
  late: boolean;
};

/** A document, a video or a 3D model. */
export type JobFile = {
  id: string;
  name: string;
  category: string;
  bytes: number;
  status: "hidden" | "pending" | "published";
  added_by: string;
  published_on: string | null;
};

export type System = { id: string; name: string; quantity: string; detail: string };

/** Something with a name, to choose in a list. */
export type Choice = { id: string; name: string };

/** A design workspace of CPG Studio attached to the job. */
export type Design = Choice & { can_open: boolean };
