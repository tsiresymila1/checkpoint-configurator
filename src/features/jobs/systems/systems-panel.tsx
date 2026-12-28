import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import Panel, { Empty } from "@/features/jobs/page/panel";
import RowMenu from "@/features/jobs/page/row-menu";
import { deleteSystem } from "@/features/jobs/systems/system-api";
import SystemForm from "@/features/jobs/systems/system-form";
import type { System } from "@/features/jobs/types";
import { useAction } from "@/features/jobs/use-action";

type Props = { jobId: string; systems: System[]; onChange: (systems: System[]) => void };

/** What Checkpoint delivers on this project. */
export default function SystemsPanel({ jobId, systems, onChange }: Props) {
  const [editing, setEditing] = useState<System | "new">();
  const { busy, error, run } = useAction(onChange);
  const add = (
    <Button variant="ghost" size="sm" onClick={() => setEditing("new")}>
      <Plus /> Add a system
    </Button>
  );
  return (
    <Panel title="Systems" action={add} error={error}>
      {!systems.length && <Empty>No system yet.</Empty>}
      <ul>
        {systems.map((system) => (
          <li key={system.id} className="flex items-center gap-3 border-b border-border py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm">{system.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {[system.quantity, system.detail].filter(Boolean).join(" · ")}
              </p>
            </div>
            <RowMenu
              label={`Actions for ${system.name}`}
              disabled={busy}
              actions={[
                { label: "Edit", onSelect: () => setEditing(system) },
                { label: "Delete", onSelect: () => run(deleteSystem(jobId, system.id)) },
              ]}
            />
          </li>
        ))}
      </ul>
      {editing && (
        <SystemForm
          jobId={jobId}
          system={editing === "new" ? undefined : editing}
          onSaved={onChange}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Panel>
  );
}
