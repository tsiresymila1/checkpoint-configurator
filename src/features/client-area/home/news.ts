import type { MyArea, MyFile, MyJob } from "@/features/client-area/client-api";
import { isVideo } from "@/features/client-area/documents/file-kinds";

export type News = { key: string; day: string; job: MyJob; kind: "file" | "video" | "note" | "stage"; title: string; file?: MyFile };
const SHOWN = 7;

/** What the team shared or finished, the newest first. */
export function newsOf({ jobs, files, notes }: MyArea): News[] {
  const news = jobs.flatMap((job): News[] => [
    ...files
      .filter((file) => file.job_id === job.id && file.published_on)
      .map((file) => ({ key: file.id, day: file.published_on!, job, kind: isVideo(file) ? "video" : "file", title: file.name, file }) as const),
    ...notes
      .filter((note) => note.job_id === job.id && note.published_on)
      .map((note) => ({ key: note.id, day: note.published_on!, job, kind: "note", title: note.title }) as const),
    ...job.stages
      .filter((stage) => stage.done_on)
      .map((stage) => ({ key: stage.id, day: stage.done_on!, job, kind: "stage", title: stage.name }) as const),
  ]);
  return news.sort((a, b) => b.day.localeCompare(a.day)).slice(0, SHOWN);
}
