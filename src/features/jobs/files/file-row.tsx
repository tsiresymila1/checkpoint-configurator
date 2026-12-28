import { useState } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { deleteFile, fileLink, updateFile } from "@/features/jobs/files/file-api";
import FileForm from "@/features/jobs/files/file-form";
import { showSize } from "@/features/jobs/files/file-kinds";
import RowMenu from "@/features/jobs/page/row-menu";
import type { JobFile } from "@/features/jobs/types";
import { showDate } from "@/lib/dates";

type Props = {
  jobId: string;
  file: JobFile;
  busy: boolean;
  run: (change: Promise<JobFile[]>) => Promise<void>;
  onChange: (files: JobFile[]) => void;
};

function visibility({ status, published_on }: JobFile) {
  if (status === "published") return `Published ${published_on ? showDate(published_on) : ""}`.trim();
  return status === "pending" ? "Hidden from the client, to accept" : "Hidden from the client";
}

export default function FileRow({ jobId, file, busy, run, onChange }: Props) {
  const [open, setOpen] = useState<"edit" | "delete">();
  const close = () => setOpen(undefined);
  const { id, name, category } = file;
  const published = file.status === "published";
  const toggle = () => run(updateFile(jobId, id, { name, category, published: !published }));
  const remove = () => {
    close();
    void run(deleteFile(jobId, id));
  };
  const actions = [
    { label: "Edit", onSelect: () => setOpen("edit") },
    { label: "Delete", onSelect: () => setOpen("delete") },
  ];
  return (
    <li className="flex items-center gap-4 border-b border-border py-3.5">
      <div className="min-w-0 flex-1">
        <a href={fileLink(jobId, id)} target="_blank" rel="noreferrer" className="break-words text-sm hover:underline">
          {name}
        </a>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {[category, showSize(file.bytes), file.added_by, visibility(file)].join(" · ")}
        </p>
      </div>
      <Button variant="ghost" size="sm" disabled={busy} onClick={toggle}>
        {published ? "Hide" : "Publish"}
      </Button>
      <RowMenu label={`Actions for ${name}`} disabled={busy} actions={actions} />
      {open === "edit" && <FileForm jobId={jobId} file={file} onSaved={onChange} onClose={close} />}
      <ConfirmDialog
        open={open === "delete"}
        onOpenChange={close}
        title="Delete this file?"
        description={`${name} is removed from the project, for the client too.`}
        confirmLabel="Delete"
        destructive
        onConfirm={remove}
      />
    </li>
  );
}
