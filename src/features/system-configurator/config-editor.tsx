import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import ConfirmDialog from "@/components/confirm-dialog";
import { Pencil } from "lucide-react";
import type { SystemConfiguratorCatalog, SystemConfiguratorConfigEntry } from "./systems";

export default function SystemConfiguratorConfigEditor({
  catalog,
  onChange,
}: {
  catalog: SystemConfiguratorCatalog;
  onChange: (v: SystemConfiguratorCatalog) => void;
}) {
  const [mode, setMode] = useState<"add" | "edit" | null>(null);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const active =
    catalog.configs.find((c) => c.id === catalog.activeConfigId) ?? catalog.configs[0];

  function open(next: "add" | "edit") {
    setName(next === "add" ? `Configuration ${catalog.configs.length + 1}` : active?.name ?? "");
    setMode(next);
  }

  return (
    <div className="system-configurator-config-picker">
      <label>Configuration</label>
      <Select
        aria-label="Active racking configuration"
        value={active?.id ?? ""}
        options={catalog.configs.map((c) => ({ value: c.id, label: c.name }))}
        onValueChange={(id) => onChange({ ...catalog, activeConfigId: id })}
      />
      <Button variant="ghost" size="icon" aria-label="Edit configuration" title="Edit configuration" onClick={() => open("edit")}>
        <Pencil size={16} />
      </Button>
      {catalog.configs.length < 20 && (
        <Button variant="outline" size="sm" onClick={() => open("add")}>
          Add
        </Button>
      )}
      <Dialog open={mode !== null} onOpenChange={(v) => { if (!v) setMode(null); }}>
        <DialogContent className="modal">
          <DialogHeader>
            <DialogTitle>{mode === "add" ? "Add racking configuration" : "Edit racking configuration"}</DialogTitle>
            <DialogDescription>
              Each configuration has its own bay design. Multiple bays are assembled in the Warehouse Wizard.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <label>
              Configuration name
              <Input autoFocus aria-label="Configuration name" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          </DialogBody>
          <DialogFooter>
            {mode === "edit" && (
              <Button variant="ghost" disabled={catalog.configs.length === 1} onClick={() => setDeleting(true)}>
                Remove configuration
              </Button>
            )}
            <Button variant="outline" onClick={() => setMode(null)}>Cancel</Button>
            <Button
              disabled={!name.trim()}
              onClick={() => {
                if (mode === "add") {
                  const id = crypto.randomUUID();
                  onChange({
                    ...catalog,
                    activeConfigId: id,
                    configs: [...catalog.configs, { id, name: name.trim(), config: {} }],
                  });
                } else if (active) {
                  onChange({
                    ...catalog,
                    configs: catalog.configs.map((c) => (c.id === active.id ? { ...c, name: name.trim() } : c)),
                  });
                }
                setMode(null);
              }}
            >
              {mode === "add" ? "Add" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Remove racking configuration?"
        description="Its design will be removed."
        confirmLabel="Remove configuration"
        destructive
        onConfirm={() => {
          const configs = catalog.configs.filter((c) => c.id !== active?.id);
          onChange({ version: 2, activeConfigId: configs[0]?.id ?? "", configs });
          setDeleting(false);
          setMode(null);
        }}
      />
    </div>
  );
}
