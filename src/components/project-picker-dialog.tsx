import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import { useProject } from "@/features/projects/project-provider";

/**
 * Asks which project a tool works on. The project last used is chosen already (the latest), so
 * confirming is one click; the list can be searched. `zohoOnly` keeps the projects made from Zoho (the
 * tools that read Client Data need one).
 */
export default function ProjectPickerDialog({
  open,
  tool,
  zohoOnly = false,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  tool: string;
  zohoOnly?: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (projectId: string) => void;
}) {
  const { project, projects, refreshList } = useProject();
  const [query, setQuery] = useState(""),
    [chosen, setChosen] = useState("");
  useEffect(() => {
    if (open) void refreshList().catch(() => undefined);
    setQuery("");
  }, [open]);
  const eligible = useMemo(
    () => projects.filter((p) => !zohoOnly || p.zoho_link),
    [projects, zohoOnly],
  );
  // The latest: the project last opened, else the last one made (the list is in the order they were made).
  const latest =
    eligible.find((p) => p.id === project?.id)?.id ?? eligible.at(-1)?.id ?? "";
  useEffect(() => {
    if (open) setChosen(latest);
  }, [open, latest]);
  const shown = eligible.filter((p) =>
    p.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const ordered = [
    ...shown.filter((p) => p.id === latest),
    ...shown.filter((p) => p.id !== latest).reverse(),
  ];
  const confirm = () => {
    if (!chosen) return;
    onOpenChange(false);
    onPick(chosen);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="modal project-picker">
        <DialogHeader>
          <DialogTitle>Choose a design</DialogTitle>
          <DialogDescription>
            {tool} works on a design.
            {zohoOnly ? " Only the designs made from Zoho are listed." : ""}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {eligible.length > 6 && (
            <div className="workspace-search project-picker-search">
              <Search size={17} />
              <Input
                aria-label="Search designs"
                placeholder="Search designs..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          )}
          {!eligible.length ? (
            <p>
              {zohoOnly
                ? "No design was made from Zoho yet. Create one from a deal in Designs."
                : "You have no design yet. Create one in Designs."}
            </p>
          ) : (
            <ul className="project-picker-list" role="listbox" aria-label="Designs">
              {ordered.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={chosen === p.id}
                    data-chosen={chosen === p.id}
                    onClick={() => setChosen(p.id)}
                    onDoubleClick={() => {
                      setChosen(p.id);
                      onOpenChange(false);
                      onPick(p.id);
                    }}
                  >
                    <strong>{p.name}</strong>
                    <small>
                      {[
                        p.id === latest && "Latest",
                        p.zoho_link && "Zoho",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </button>
                </li>
              ))}
              {!ordered.length && <li className="project-picker-empty">No design matches.</li>}
            </ul>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!chosen} onClick={confirm}>
            Open {tool}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
