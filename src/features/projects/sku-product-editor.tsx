import { palletDefaults } from "@/PalletCalculator";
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
import { useId, useState } from "react";
import type { SkuCatalog } from "./sku-products";
export default function SkuProductEditor({
  catalog,
  onChange,
  projectName = "",
}: {
  projectName?: string;
  catalog: SkuCatalog;
  onChange: (v: SkuCatalog) => void;
}) {
  const [mode, setMode] = useState<"add" | "edit" | null>(null),
    [name, setName] = useState(""),
    [sku, setSku] = useState(""),
    [deleting, setDeleting] = useState(false);
  const formId = useId();
  const active =
    catalog.products.find((p) => p.id === catalog.activeProductId) ??
    catalog.products[0];
  function open(next: "add" | "edit") {
    // A new product is named "Project Name / SKU 1", "Project Name / SKU 2"…
    const count = catalog.products.length + 1;
    setName(next === "add" ? `${projectName ? projectName + " / " : ""}SKU ${count}` : active.name);
    setSku(next === "add" ? `SKU-${String(count).padStart(3, "0")}` : active.sku);
    setMode(next);
  }
  return (
    <div className="sku-product-picker">
      <Select
        aria-label="Active SKU product"
        value={active.id}
        options={[
          ...catalog.products.map((p) => ({
            value: p.id,
            label: `${p.name} - ${p.sku}`,
          })),
          ...(catalog.products.length < 20
            ? [{ value: "__add_sku__", label: "+ Add product" }]
            : []),
        ]}
        onValueChange={(id) =>
          id === "__add_sku__"
            ? open("add")
            : onChange({ ...catalog, activeProductId: id })
        }
      />
      <Button
        variant="ghost"
        size="icon"
        aria-label="Edit SKU product"
        title="Edit product"
        onClick={() => open("edit")}
      >
        <Pencil size={16} />
      </Button>
      <Dialog
        open={mode !== null}
        onOpenChange={(v) => {
          if (!v) setMode(null);
        }}
      >
        <DialogContent className="modal sku-product-dialog">
          <DialogHeader>
            <DialogTitle>
              {mode === "add" ? "Add SKU product" : "Edit SKU product"}
            </DialogTitle>
            <DialogDescription>
              Each product has its own SKU Wizard configuration and loads
              automatically in WH Wizard.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <form
              id={formId}
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim() || !sku.trim()) return;
                if (mode === "add") {
                  const id = crypto.randomUUID();
                  onChange({
                    ...catalog,
                    activeProductId: id,
                    products: [
                      ...catalog.products,
                      {
                        id,
                        name: name.trim(),
                        sku: sku.trim(),
                        settings: structuredClone(palletDefaults),
                      },
                    ],
                  });
                } else
                  onChange({
                    ...catalog,
                    products: catalog.products.map((p) =>
                      p.id === active.id
                        ? { ...p, name: name.trim(), sku: sku.trim() }
                        : p,
                    ),
                  });
                setMode(null);
              }}
            >
              <label>
                Product name (Project Name / SKU 1)
                <Input
                  autoFocus
                  aria-label="SKU product name"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                SKU
                <Input
                  aria-label="SKU code"
                  required
                  maxLength={80}
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                />
              </label>
            </form>
          </DialogBody>
          <DialogFooter>
            {mode === "edit" && (
              <Button
                variant="ghost"
                disabled={catalog.products.length === 1}
                onClick={() => setDeleting(true)}
              >
                Remove product
              </Button>
            )}
            <Button variant="outline" onClick={() => setMode(null)}>
              Cancel
            </Button>
            <Button form={formId} disabled={!name.trim() || !sku.trim()}>
              {mode === "add" ? "Add product" : "Save product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Remove SKU product?"
        description="Its SKU Wizard configuration will be removed. Existing WH Wizard rows keep their last dimensions."
        confirmLabel="Remove product"
        destructive
        onConfirm={() => {
          const products = catalog.products.filter((p) => p.id !== active.id);
          onChange({ ...catalog, products, activeProductId: products[0].id });
          setDeleting(false);
          setMode(null);
        }}
      />
    </div>
  );
}
