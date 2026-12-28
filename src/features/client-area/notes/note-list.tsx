import { Info, TriangleAlert } from "lucide-react";
import { useLanguage } from "@/features/client-area/language";
import { Empty } from "@/features/client-area/ui/card";
import type { Note } from "@/features/jobs/types";

/** The instructions of a project, the important ones first. */
export default function NoteList({ notes }: { notes: Note[] }) {
  if (!notes.length)
    return <Empty title="No instruction yet" text="Precautions and operating notes for this project will appear here." />;
  return notes.map((note) => <NoteCard key={note.id} note={note} />);
}

export function NoteCard({ note }: { note: Note }) {
  const { t, date } = useLanguage();
  const Icon = note.important ? TriangleAlert : Info;
  const facts = [note.important && t("Important"), note.published_on && t("published {date}", { date: date(note.published_on) })];
  return (
    <article
      className={`mb-3 flex gap-4 rounded-lg border p-5 ${note.important ? "border-amber-500 bg-amber-400/10" : "border-border bg-card"}`}
    >
      <Icon aria-hidden className={`mt-0.5 size-5 ${note.important ? "text-amber-600" : "text-brand-aqua-ink"}`} />
      <div className="min-w-0">
        <h3 className="text-base font-semibold">{note.title}</h3>
        <p className="mt-1 max-w-[70ch] break-words whitespace-pre-line">{note.text}</p>
        <p className="mt-2 text-xs text-muted-foreground">{facts.filter(Boolean).join(" · ")}</p>
      </div>
    </article>
  );
}
