import { eventPhoto, type MyFile, type MyJob } from "@/features/client-area/client-api";
import type { SiteEvent } from "@/features/jobs/types";

export type Line = { key: string; day: string; job: MyJob; kind: string; title: string; text?: string; photo?: string; event: boolean };

/** Everything that changed on these sites, the newest first: what the team wrote, the stages finished, the new drawings. */
export function historyOf(jobs: MyJob[], events: SiteEvent[], files: MyFile[]): Line[] {
  const lines = jobs.flatMap((job): Line[] => [
    ...events
      .filter((event) => event.job_id === job.id)
      .map(({ id, happened_on, kind, title, text, photo }) => ({
        key: id, day: happened_on, job, kind, title, text, photo: photo && eventPhoto(id), event: true,
      })),
    ...job.stages
      .filter((stage) => stage.done_on)
      .map((stage) => ({ key: stage.id, day: stage.done_on!, job, kind: "Stage finished", title: stage.name, event: false })),
    ...files
      .filter((file) => file.job_id === job.id && file.category === "As-built drawings" && file.published_on)
      .map((file) => ({ key: file.id, day: file.published_on!, job, kind: "Drawing", title: file.name, event: false })),
  ]);
  return lines.sort((a, b) => b.day.localeCompare(a.day));
}
