import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import Panel, { Empty } from "@/features/jobs/page/panel";
import { addStandardStages } from "@/features/jobs/stages/stage-api";
import StageForm from "@/features/jobs/stages/stage-form";
import StageRow from "@/features/jobs/stages/stage-row";
import type { Stage } from "@/features/jobs/types";
import { useAction } from "@/features/jobs/use-action";

type Props = { jobId: string; stages: Stage[]; onChange: (stages: Stage[]) => void };

export default function StagesPanel({ jobId, stages, onChange }: Props) {
  const [adding, setAdding] = useState(false);
  const { busy, error, run } = useAction(onChange);
  const add = (
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAdding(true)}>
      <Plus /> Add a stage
    </Button>
  );
  return (
    <Panel title="Stages" action={add} error={error}>
      {!stages.length && (
        <>
          <Empty>No stage yet. Start with the usual ones, then set the dates.</Empty>
          <Button variant="outline" disabled={busy} onClick={() => run(addStandardStages(jobId))}>
            Add the usual stages
          </Button>
        </>
      )}
      <ol>
        {stages.map((stage, index) => (
          <StageRow
            key={stage.id}
            jobId={jobId}
            stage={stage}
            first={index === 0}
            last={index === stages.length - 1}
            busy={busy}
            run={run}
            onChange={onChange}
          />
        ))}
      </ol>
      {adding && <StageForm jobId={jobId} onSaved={onChange} onClose={() => setAdding(false)} />}
    </Panel>
  );
}
