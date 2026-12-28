import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import Panel, { Empty } from "@/features/jobs/page/panel";
import SystemForm from "@/features/jobs/systems/system-form";
import SystemRow from "@/features/jobs/systems/system-row";
import type { System } from "@/features/jobs/types";
import { useAction } from "@/features/jobs/use-action";

type Props = { jobId: string; systems: System[]; onChange: (systems: System[]) => void };

/** What Checkpoint delivers on this project. */
export default function SystemsPanel({ jobId, systems, onChange }: Props) {
  const [adding, setAdding] = useState(false);
  const { busy, error, run } = useAction(onChange);
  const add = (
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAdding(true)}>
      <Plus /> Add a system
    </Button>
  );
  return (
    <Panel title="Systems" action={add} error={error}>
      {!systems.length && <Empty>No system yet.</Empty>}
      <ul>
        {systems.map((system) => (
          <SystemRow key={system.id} jobId={jobId} system={system} busy={busy} run={run} onChange={onChange} />
        ))}
      </ul>
      {adding && <SystemForm jobId={jobId} onSaved={onChange} onClose={() => setAdding(false)} />}
    </Panel>
  );
}
