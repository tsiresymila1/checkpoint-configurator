import { Eye, MessageSquare } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useArea } from "@/features/client-area/area";
import { fileLink, issuePhoto, writeMessage, type MyFile, type MyJob } from "@/features/client-area/client-api";
import DrawingWindow from "@/features/client-area/issues/drawing-window";
import IssueTag from "@/features/client-area/issues/issue-tag";
import { useLanguage } from "@/features/client-area/language";
import { placeOf } from "@/features/client-area/projects/progress";
import ActionWindow from "@/features/client-area/ui/action-window";
import { TextLink } from "@/features/client-area/ui/links";
import { useNotice } from "@/features/client-area/ui/notice";
import Picture from "@/features/client-area/viewers/picture";
import type { Issue } from "@/features/jobs/types";

/** A problem with its photo, the whole exchange, and the next action. With `job`, the project is written too. */
export default function IssueCard({ issue, job }: { issue: Issue; job?: MyJob }) {
  const { t, date } = useLanguage();
  const drawing = useArea().files.find((file) => file.id === issue.file_id);
  return (
    <article className="mb-3 flex flex-wrap gap-4 rounded-lg border border-border bg-card p-5">
      {issue.photo && (
        <a href={issuePhoto(issue.id)} target="_blank" rel="noreferrer">
          <Picture
            src={issuePhoto(issue.id)}
            alt={t("Photo of the problem")}
            frame="h-28 w-40 overflow-hidden rounded-md border border-border"
            className="size-full object-cover"
            quiet
          />
        </a>
      )}
      <div className="min-w-0 flex-1 basis-72">
        <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold">
          {issue.zone || t("Reported problem")} <IssueTag issue={issue} />
        </h3>
        {job && <TextLink to={`/my/projects/${job.id}?tab=issues`} className="text-xs">{`${job.name} · ${placeOf(job)}`}</TextLink>}
        <p className="mt-1 max-w-[70ch] break-words whitespace-pre-line">{issue.text}</p>
        <p className="mt-1 text-xs text-muted-foreground">{issue.author} · {date(issue.reported_on)}</p>
        <Messages messages={issue.messages} />
        <Actions issue={issue} drawing={drawing} />
      </div>
    </article>
  );
}

function Messages({ messages }: Pick<Issue, "messages">) {
  const { date } = useLanguage();
  if (!messages.length) return null;
  return (
    <ol className="mt-3 grid max-w-[75ch] gap-2">
      {messages.map(({ text, author, by_team, written_on }, index) => (
        <li key={index} className={`rounded-md p-3 text-sm ${by_team ? "bg-brand-aqua/10" : "bg-muted"}`}>
          <p className="break-words whitespace-pre-line">{text}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {[by_team ? `${author}, Checkpoint` : author, date(written_on)].join(" · ")}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Actions({ issue, drawing }: { issue: Issue; drawing?: MyFile }) {
  const { t } = useLanguage();
  const { change } = useArea();
  const notify = useNotice();
  const [open, setOpen] = useState<"reply" | "drawing">();
  const close = () => setOpen(undefined);
  async function reply({ text }: Record<string, string>) {
    change(await writeMessage(issue.id, text));
    notify("Reply sent");
  }
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <Button variant={issue.waiting_for === "client" ? "default" : "outline"} size="lg" className="px-4" onClick={() => setOpen("reply")}>
        <MessageSquare aria-hidden /> {t(issue.resolved ? "Not solved: write again" : "Reply")}
      </Button>
      {drawing && (
        <Button variant="outline" size="lg" className="px-4" onClick={() => setOpen("drawing")}>
          <Eye aria-hidden /> {t("Show on drawing")}
        </Button>
      )}
      {open === "reply" && (
        <ActionWindow
          title={issue.zone || "Reported problem"}
          text="Your Checkpoint team reads your message in the portal."
          submit="Send"
          fields={[{ name: "text", label: "Your message", type: "textarea", required: true }]}
          onSubmit={reply}
          onClose={close}
        />
      )}
      {open === "drawing" && <DrawingWindow src={fileLink(drawing!.id)} name={drawing!.name} issue={issue} onClose={close} />}
    </div>
  );
}
