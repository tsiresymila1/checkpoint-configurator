import { deleteEvent, eventPhoto, saveEvent } from "@/features/jobs/events/event-api";
import EventForm from "@/features/jobs/events/event-form";
import PartPanel from "@/features/jobs/page/part-panel";
import type { SiteEvent } from "@/features/jobs/types";
import { showDate } from "@/lib/dates";

type Props = { jobId: string; events: SiteEvent[]; onChange: (events: SiteEvent[]) => void };

/** The history of the site. The photos become the timelapse of the client. */
export default function EventsPanel({ jobId, events, onChange }: Props) {
  const lineOf = (event: SiteEvent) => {
    const { id, happened_on, kind, title, text, published } = event;
    return {
      title,
      text,
      picture: event.photo && eventPhoto(event),
      facts: [showDate(happened_on), kind, published ? "Published" : "Hidden from the client"],
      action: {
        label: published ? "Hide" : "Publish",
        change: () => saveEvent(jobId, id, { happened_on, kind, title, text, photo: null, published: !published }),
      },
    };
  };
  return (
    <PartPanel
      title="Site history"
      one="a change"
      empty="No change yet. Installations, inspections and repairs, with a photo, tell the story of the site."
      rows={events}
      lineOf={lineOf}
      form={(props) => <EventForm jobId={jobId} {...props} />}
      remove={(event) => deleteEvent(jobId, event.id)}
      onChange={onChange}
    />
  );
}
