import type { Client } from "@/features/clients/client-api";

/** A job is one contract with a client. On screen it is called a project. */
export type Job = {
  id: string;
  deal: string;
  name: string;
  description: string;
  city: string;
  picture: string;
  delivered: boolean;
  /** The date is not always known. */
  delivered_on: string | null;
  from_zoho: boolean;
  client: Client;
  stages: Stage[];
  systems: System[];
  designs: Design[];
  team: Choice[];
  tasks: Task[];
  files: JobFile[];
  notes: Note[];
  issues: Issue[];
  payments: Payment[];
  events: SiteEvent[];
  orders: Order[];
  labels: Label[];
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

/** Work to do. Only the team sees it, unless it is shared with the client. */
export type Task = {
  id: string;
  title: string;
  note: string;
  status: "todo" | "doing" | "done";
  shared: boolean;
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

/** An instruction for the client. The client reads it once it is published. */
export type Note = {
  id: string;
  job_id: string;
  title: string;
  text: string;
  important: boolean;
  published_on: string | null;
};

/** A problem reported on the site. `x` and `y` are the spot on the drawing, in percent. */
export type Issue = {
  id: string;
  job_id: string;
  author: string;
  zone: string;
  text: string;
  photo: string;
  file_id: string | null;
  x: number | null;
  y: number | null;
  resolved: boolean;
  reported_on: string;
  messages: { author: string; by_team: boolean; text: string; written_on: string }[];
  waiting_for: "client" | "team" | null;
};

export type Payment = {
  id: string;
  job_id: string;
  stage_id: string | null;
  label: string;
  number: string;
  cents: number;
  due_on: string;
  paid_on: string | null;
  state: "paid" | "late" | "due";
};

/** What changed on the site one day. `photo` is the name of the picture, or empty. */
export type SiteEvent = {
  id: string;
  job_id: string;
  happened_on: string;
  kind: string;
  title: string;
  text: string;
  photo: string;
  published: boolean;
};

export type Order = {
  id: string;
  job_id: string;
  supplier_id: string;
  supplier: string;
  number: string;
  title: string;
  status: "sent" | "confirmed" | "delivered";
  ordered_on: string;
  file_ids: string[];
};

/** A QR code placed on the site. `tab` is the part of the project it opens. */
export type Label = { id: string; place: string; tab: "documents" | "videos" | "instructions"; scans: number };

/** Something with a name, to choose in a list. */
export type Choice = { id: string; name: string };

/** A design workspace of CPG Studio attached to the job. */
export type Design = Choice & { can_open: boolean };
