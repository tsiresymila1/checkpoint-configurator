import { useState } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import RowMenu from "@/features/jobs/page/row-menu";
import SystemForm from "@/features/jobs/systems/system-form";
import { deleteSystem } from "@/features/jobs/systems/system-api";
import type { System } from "@/features/jobs/types";

type Props = {
  jobId: string;
  system: System;
  busy: boolean;
  run: (change: Promise<System[]>) => Promise<void>;
  onChange: (systems: System[]) => void;
};

export default function SystemRow({ jobId, system, busy, run, onChange }: Props) {
  const [open, setOpen] = useState<"edit" | "delete">();
  const close = () => setOpen(undefined);
  const remove = () => {
    close();
    void run(deleteSystem(jobId, system.id));
  };
  const actions = [
    { label: "Edit", onSelect: () => setOpen("edit") },
    { label: "Delete", onSelect: () => setOpen("delete") },
  ];
  return (
    <li className="flex items-center gap-3 border-b border-border py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm">{system.name}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {[system.quantity, system.detail].filter(Boolean).join(" · ")}
        </p>
      </div>
      <RowMenu label={`Actions for ${system.name}`} disabled={busy} actions={actions} />
      {open === "edit" && <SystemForm jobId={jobId} system={system} onSaved={onChange} onClose={close} />}
      <ConfirmDialog
        open={open === "delete"}
        onOpenChange={close}
        title="Delete this system?"
        description={`${system.name} is removed from the project.`}
        confirmLabel="Delete"
        destructive
        onConfirm={remove}
      />
    </li>
  );
}
