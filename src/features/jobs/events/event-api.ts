import type { Upload } from "@/features/jobs/files/send-pieces";
import { partApi } from "@/features/jobs/page/part-api";
import type { SiteEvent } from "@/features/jobs/types";

type EventInput = Omit<SiteEvent, "id" | "job_id" | "photo"> & { photo: Upload | null };

export const { save: saveEvent, remove: deleteEvent } = partApi<SiteEvent, EventInput>("events");
export const eventPhoto = (event: SiteEvent) => `/api/jobs/${event.job_id}/events/${event.id}/photo`;
