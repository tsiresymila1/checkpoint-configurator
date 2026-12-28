import { useState, type ReactNode } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import RowMenu from "@/features/jobs/page/row-menu";

export type Line<Row> = {
  title: string;
  facts: (string | false | null | undefined)[];
  /** Something to look at first, such as a late payment. */
  alert?: string | false;
  text?: string;
  picture?: string | false;
  /** Opens something about the line, without changing it. */
  look?: { label: string; onClick: () => void };
  action?: { label: string; change: () => Promise<Row[]> };
};

type Props<Row> = {
  line: Line<Row>;
  busy: boolean;
  run: (change: Promise<Row[]>) => Promise<void>;
  onDelete: () => void;
  form: (onClose: () => void) => ReactNode;
};

export default function PartRow<Row>({ line, busy, run, onDelete, form }: Props<Row>) {
  const { title, facts, alert, text, picture, look, action } = line;
  const [open, setOpen] = useState<"edit" | "delete">();
  const close = () => setOpen(undefined);
  const actions = [
    { label: "Edit", onSelect: () => setOpen("edit") },
    { label: "Delete", onSelect: () => setOpen("delete") },
  ];
  return (
    <li className="flex items-center gap-4 border-b border-border py-3.5">
      {picture && <img src={picture} alt="" loading="lazy" className="h-14 w-20 shrink-0 rounded-md object-cover" />}
      <div className="min-w-0 flex-1">
        <p className="text-sm break-words">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {alert && <span className="text-destructive">{alert} · </span>}
          {facts.filter(Boolean).join(" · ")}
        </p>
        {text && <p className="mt-1.5 max-w-[60ch] text-sm whitespace-pre-line text-muted-foreground">{text}</p>}
      </div>
      {look && <Button variant="ghost" size="sm" onClick={look.onClick}>{look.label}</Button>}
      {action && (
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(action.change())}>
          {action.label}
        </Button>
      )}
      <RowMenu label={`Actions for ${title}`} disabled={busy} actions={actions} />
      {open === "edit" && form(close)}
      <ConfirmDialog
        open={open === "delete"}
        onOpenChange={close}
        title={`Delete ${title}?`}
        description="It is removed from the project, for the client too."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          close();
          onDelete();
        }}
      />
    </li>
  );
}
