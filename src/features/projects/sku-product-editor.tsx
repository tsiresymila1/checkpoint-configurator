import { palletDefaults } from "@/PalletCalculator";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import ConfirmDialog from "@/components/confirm-dialog";
import { useState } from "react";
import type { SkuCatalog } from "./sku-products";
export default function SkuProductEditor({
  catalog,
  onChange,
}: {
  catalog: SkuCatalog;
  onChange: (v: SkuCatalog) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const active =
    catalog.products.find((p) => p.id === catalog.activeProductId) ??
    catalog.products[0];
  const patch = (value: Partial<typeof active>) =>
    onChange({
      ...catalog,
      products: catalog.products.map((p) =>
        p.id === active.id ? { ...p, ...value } : p,
      ),
    });
  return (
    <section className="sku-product-editor" aria-label="Product catalogue">
      <label>
        Product
        <Select
          aria-label="Active SKU product"
          value={active.id}
          options={catalog.products.map((p) => ({
            value: p.id,
            label: `${p.name} - ${p.sku}`,
          }))}
          onValueChange={(id) => onChange({ ...catalog, activeProductId: id })}
        />
      </label>
      <label>
        Product name
        <Input
          aria-label="SKU product name"
          maxLength={80}
          value={active.name}
          onChange={(e) => {
            if (e.target.value.trim()) patch({ name: e.target.value });
          }}
        />
      </label>
      <label>
        SKU
        <Input
          aria-label="SKU code"
          maxLength={80}
          value={active.sku}
          onChange={(e) => {
            if (e.target.value.trim()) patch({ sku: e.target.value });
          }}
        />
      </label>
      <Button
        variant="outline"
        disabled={catalog.products.length >= 20}
        onClick={() => {
          const id = crypto.randomUUID();
          onChange({
            ...catalog,
            activeProductId: id,
            products: [
              ...catalog.products,
              {
                id,
                name: `Product ${catalog.products.length + 1}`,
                sku: `SKU-${id.slice(0, 8)}`,
                settings: structuredClone(palletDefaults),
              },
            ],
          });
        }}
      >
        Add product
      </Button>
      <Button
        variant="ghost"
        disabled={catalog.products.length === 1}
        onClick={() => setDeleting(true)}
      >
        Remove product
      </Button>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Remove SKU product?"
        description="Its SKU Wizard configuration will be removed. Existing WH Wizard rows keep their last dimensions and can be linked to another product."
        confirmLabel="Remove product"
        destructive
        onConfirm={() => {
          const products = catalog.products.filter((p) => p.id !== active.id);
          onChange({ ...catalog, products, activeProductId: products[0].id });
          setDeleting(false);
        }}
      />
    </section>
  );
}
