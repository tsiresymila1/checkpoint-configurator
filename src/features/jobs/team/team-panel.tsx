import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import Panel, { Empty } from "@/features/jobs/page/panel";
import PickForm from "@/features/jobs/page/pick-form";
import RowMenu from "@/features/jobs/page/row-menu";
import { addPerson, removePerson, teamChoices } from "@/features/jobs/team/team-api";
import type { Choice } from "@/features/jobs/types";
import { useAction } from "@/features/jobs/use-action";

type Props = { jobId: string; team: Choice[]; onChange: (team: Choice[]) => void };

/** The members who can open this project. Only an administrator changes it. */
export default function TeamPanel({ jobId, team, onChange }: Props) {
  const isAdmin = useAuth().user?.role === "admin";
  const [adding, setAdding] = useState(false);
  const { busy, error, run } = useAction(onChange);
  const add = isAdmin && (
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAdding(true)}>
      <Plus /> Add a person
    </Button>
  );
  return (
    <Panel title="Team" action={add} error={error}>
      {!team.length && <Empty>Only the administrators can open this project.</Empty>}
      <ul>
        {team.map((person) => (
          <li key={person.id} className="flex min-h-12 items-center gap-3 border-b border-border py-2">
            <p className="min-w-0 flex-1 text-sm">{person.name}</p>
            {isAdmin && (
              <RowMenu
                label={`Actions for ${person.name}`}
                disabled={busy}
                actions={[{ label: "Remove", onSelect: () => run(removePerson(jobId, person.id)) }]}
              />
            )}
          </li>
        ))}
      </ul>
      {adding && (
        <PickForm
          title="Add a person"
          label="Team member"
          empty="Every member can already open this project. New accounts are created on the Users page."
          submitLabel="Add person"
          load={() => teamChoices(jobId)}
          onPick={async (id) => onChange(await addPerson(jobId, id))}
          onClose={() => setAdding(false)}
        />
      )}
    </Panel>
  );
}
