import { api, json } from "@/api";
import type { Quantities, SECTIONS } from "./domain/estimate";
import type { Saved } from "./domain/types";
import type { Verdict } from "./domain/verdict";

export type Summary = {
  sqft: number; positions: number; asked: number; verdict: Verdict["kind"]; width: number; length: number;
  /** Kind, x, z, width and length of each area: the small plan of a card. */
  zones: [string, number, number, number, number][];
};
type Titles = { name: string; customer: string; location: string };
export type ProjectWrite = Titles & { state: Saved; summary: Summary };
export type ProjectCard = Titles & { id: string; summary: Summary; revision: number; created_at: number; updated_at: number; sent_at: number | null; /** When its owner was told that it will be deleted. */ warned_at?: number | null };
export type Project = ProjectCard & { state: unknown };
export type ReceivedCard = Titles & { id: string; summary: Summary; sent_at: number; sender: { name: string; email: string; company: string } };
export type Received = ReceivedCard & { state: unknown };
/** `at` is in seconds. */
export type Problem = { id: string; at: number; person: string; email: string; project_id: string; project: string; text: string };
export type Section = { id: keyof typeof SECTIONS; low: number | null; high: number | null };
export type Estimate = { sections: Section[]; low: number; high: number; complete: boolean; /** The region whose prices were used, by the postal code. */ region?: { name: string; source: string; on: string } | null; /** Seconds: when Checkpoint last saved its prices. */ priced_at: number | null };
export type Rates = { racking: Record<string, number>; trucks: Record<string, number>; building: number; slab: number; dock_door: number; installation: number; freight: number; contingency: number; below: number; above: number; regions: Region[] };
/** `freight` null: the general one. A price of zero too. */
export type Region = { name: string; postal: string[]; building: number; slab: number; dock_door: number; freight: number | null; source: string; on: string };

/** The study as it is now, for a request such as "two more doors". No name goes with it. */
export type Figures = { building: "new" | "existing"; positions: number } & Record<string, number | string | undefined>;
export type Rewritten = { phrases: string[]; not_possible: string[] };

const at = (id: string) => `/lite/projects/${id}`;
export const lite = {
  list: () => api<ProjectCard[]>("/lite/projects"),
  read: (id: string) => api<Project>(at(id)),
  create: (project: ProjectWrite) => api<Project>("/lite/projects", json(project)),
  save: (id: string, project: ProjectWrite & { revision: number }) => api<ProjectCard>(at(id), json(project, "PUT")),
  remove: (id: string) => api<void>(at(id), { method: "DELETE" }),
  send: (id: string) => api<ProjectCard>(`${at(id)}/send`, json({})),
  reportProblem: (id: string, text: string) => api<void>(`${at(id)}/problem`, json({ text })),
  problems: () => api<Problem[]>("/lite/problems"),
  estimate: (asked: Quantities) => api<Estimate>("/lite/estimate", json(asked)),
  ask: (text: string, now: Figures) => api<Rewritten>("/lite/ask", json({ text, now })),
  received: () => api<ReceivedCard[]>("/lite/received"),
  readReceived: (id: string) => api<Received>(`/lite/received/${id}`),
  rates: () => api<Rates>("/lite/rates"),
  saveRates: (rates: Rates) => api<Rates>("/lite/rates", json(rates, "PUT")),
};
