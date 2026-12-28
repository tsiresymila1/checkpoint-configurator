import { Warehouse } from "lucide-react";
import { Link } from "react-router";
import Panel, { Empty } from "@/features/jobs/page/panel";
import type { Design } from "@/features/jobs/types";

export default function DesignsPanel({ designs }: { designs: Design[] }) {
  return (
    <Panel title="Designs">
      {!designs.length && <Empty>No design is attached to this project yet.</Empty>}
      <ul>
        {designs.map((design) => (
          <li key={design.id} className="border-b border-border">
            <Link to={`/workspaces/${design.id}/configurator`} className="flex items-center gap-3 py-3 text-sm hover:underline">
              <Warehouse size={16} className="text-muted-foreground" /> {design.name}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
