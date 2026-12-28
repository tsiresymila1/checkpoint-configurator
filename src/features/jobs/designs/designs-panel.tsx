import { Plus, Warehouse } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { attachDesign, designChoices, detachDesign } from "@/features/jobs/designs/design-api";
import Panel, { Empty } from "@/features/jobs/page/panel";
import PickForm from "@/features/jobs/page/pick-form";
import RowMenu from "@/features/jobs/page/row-menu";
import type { Design } from "@/features/jobs/types";
import { useAction } from "@/features/jobs/use-action";

type Props = { jobId: string; designs: Design[]; onChange: (designs: Design[]) => void };

/** The design workspaces of CPG Studio made for this project. */
export default function DesignsPanel({ jobId, designs, onChange }: Props) {
  const isAdmin = useAuth().user?.role === "admin";
  const [adding, setAdding] = useState(false);
  const { busy, error, run } = useAction(onChange);
  const add = (
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAdding(true)}>
      <Plus /> Attach a design
    </Button>
  );
  return (
    <Panel title="Designs" action={add} error={error}>
      {!designs.length && <Empty>No design is attached to this project yet.</Empty>}
      <ul>
        {designs.map((design) => (
          <li key={design.id} className="flex items-center gap-3 border-b border-border py-3">
            <Warehouse size={16} className="shrink-0 text-muted-foreground" />
            <DesignName design={design} />
            {(isAdmin || design.can_open) && (
              <RowMenu
                label={`Actions for ${design.name}`}
                disabled={busy}
                actions={[{ label: "Detach", onSelect: () => run(detachDesign(jobId, design.id)) }]}
              />
            )}
          </li>
        ))}
      </ul>
      {adding && (
        <PickForm
          title="Attach a design"
          label="Design"
          empty="All the designs you can open are already attached to a project."
          submitLabel="Attach design"
          load={() => designChoices(jobId)}
          onPick={async (id) => onChange(await attachDesign(jobId, id))}
          onClose={() => setAdding(false)}
        />
      )}
    </Panel>
  );
}

function DesignName({ design }: { design: Design }) {
  if (design.can_open)
    return (
      <Link to={`/workspaces/${design.id}/configurator`} className="min-w-0 flex-1 text-sm hover:underline">
        {design.name}
      </Link>
    );
  return (
    <div className="min-w-0 flex-1">
      <p className="text-sm">{design.name}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">Ask its owner to share it with you</p>
    </div>
  );
}
