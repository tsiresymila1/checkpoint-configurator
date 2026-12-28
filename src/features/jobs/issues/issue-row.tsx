import { useState } from "react";
import FormDialog from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import DrawingWindow from "@/features/client-area/issues/drawing-window";
import { fileLink } from "@/features/jobs/files/file-api";
import { issuePhoto, replyTo, setResolved } from "@/features/jobs/issues/issue-api";
import type { Issue } from "@/features/jobs/types";
import { showDate } from "@/lib/dates";

/** `drawing` is the name of the file on which the problem is marked. */
type Props = { issue: Issue; drawing?: string; onChange: (issues: Issue[]) => void };

export default function IssueRow({ issue, drawing, onChange }: Props) {
  const [open, setOpen] = useState<"reply" | "resolve" | "drawing">();
  const close = () => setOpen(undefined);
  const { zone, text, author, resolved, reported_on, messages, photo, waiting_for } = issue;
  const title = zone || "Reported problem";
  return (
    <li className="flex flex-wrap gap-4 border-b border-border py-4">
      {photo && (
        <a href={issuePhoto(issue)} target="_blank" rel="noreferrer">
          <img src={issuePhoto(issue)} alt="Photo of the problem" loading="lazy" className="h-20 w-28 rounded-md object-cover" />
        </a>
      )}
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {waiting_for === "team" && <span className="text-destructive">To answer · </span>}
          {[resolved ? "Resolved" : waiting_for === "client" && "Waiting for the client", author, showDate(reported_on)]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-1.5 max-w-[65ch] text-sm break-words whitespace-pre-line">{text}</p>
        {messages.map((message, index) => (
          <p key={index} className="mt-2 max-w-[65ch] border-l-2 border-border pl-3 text-sm whitespace-pre-line">
            <span className="block text-xs text-muted-foreground">
              {message.author}, {showDate(message.written_on)}
            </span>
            {message.text}
          </p>
        ))}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen("reply")}>Reply</Button>
          {!resolved && <Button variant="ghost" size="sm" onClick={() => setOpen("resolve")}>Mark resolved</Button>}
          {drawing && <Button variant="ghost" size="sm" onClick={() => setOpen("drawing")}>Show on drawing</Button>}
        </div>
      </div>
      {open === "reply" && (
        <FormDialog
          title={title}
          description={resolved ? "Your message opens the problem again." : "The person who reported it reads your message."}
          submitLabel="Send"
          fields={[{ name: "text", label: "Your message", type: "textarea", required: true }]}
          onSubmit={async (values) => onChange(await replyTo(issue, values.text))}
          onClose={close}
        />
      )}
      {open === "resolve" && (
        <FormDialog
          title="Mark as resolved"
          submitLabel="Mark resolved"
          fields={[{ name: "text", label: "Last message (optional)", type: "textarea" }]}
          onSubmit={async (values) => onChange(await setResolved(issue, true, values.text))}
          onClose={close}
        />
      )}
      {open === "drawing" && (
        <DrawingWindow src={fileLink(issue.job_id, issue.file_id!)} name={drawing!} issue={issue} onClose={close} />
      )}
    </li>
  );
}
