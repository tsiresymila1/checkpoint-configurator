import { Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import Panel, { Empty } from "@/features/jobs/page/panel";
import PartRow, { type Line } from "@/features/jobs/page/part-row";
import { useAction } from "@/features/jobs/use-action";

export type FormProps<Row> = { row?: Row; onSaved: (rows: Row[]) => void; onClose: () => void };

type Props<Row> = {
  title: string;
  /** One of them, as in "Add a payment". */
  one: string;
  empty: string;
  rows: Row[];
  /** What is written on a line, and its main action. */
  lineOf: (row: Row) => Line<Row>;
  form: (props: FormProps<Row>) => ReactNode;
  remove: (row: Row) => Promise<Row[]>;
  onChange: (rows: Row[]) => void;
};

/** A list of the project page where each line can be added, changed and deleted. */
export default function PartPanel<Row extends { id: string }>(props: Props<Row>) {
  const { title, one, empty, rows, lineOf, form, remove, onChange } = props;
  const [adding, setAdding] = useState(false);
  const { busy, error, run } = useAction(onChange);
  const add = (
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAdding(true)}>
      <Plus /> Add {one}
    </Button>
  );
  return (
    <Panel title={title} action={add} error={error}>
      {!rows.length && <Empty>{empty}</Empty>}
      <ul>
        {rows.map((row) => (
          <PartRow
            key={row.id}
            line={lineOf(row)}
            busy={busy}
            run={run}
            onDelete={() => run(remove(row))}
            form={(onClose) => form({ row, onSaved: onChange, onClose })}
          />
        ))}
      </ul>
      {adding && form({ onSaved: onChange, onClose: () => setAdding(false) })}
    </Panel>
  );
}
