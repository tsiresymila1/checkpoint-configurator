import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ListChecks, Minus, Plus, Trash2 } from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useProject } from "@/features/projects/project-provider";
import { CatalogImage } from "./catalog-image";
import type { ProductCard, SelectionLine } from "./types";

type Store = {
  lines: SelectionLine[];
  error: string;
  add: (input: { product_id: string; model: string; quantity: number; project_id: string | null; note: string }) => Promise<void>;
  update: (id: string, body: { model: string; quantity: number; note: string }) => Promise<void>;
  remove: (id: string) => Promise<void>;
};
const Selection = createContext<Store | null>(null);
export const useSelection = () => useContext(Selection)!;

/** What the user picked in the catalog to quote: kept on the server, grouped by project. */
export function SelectionProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<SelectionLine[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    void api<SelectionLine[]>("/catalog/selection")
      .then(setLines)
      .catch((e) => setError((e as Error).message));
  }, []);
  const store = useMemo<Store>(
    () => ({
      lines,
      error,
      add: async (input) => setLines(await api<SelectionLine[]>("/catalog/selection", json(input))),
      update: async (id, body) => setLines(await api<SelectionLine[]>(`/catalog/selection/${id}`, json(body, "PUT"))),
      remove: async (id) => setLines(await api<SelectionLine[]>(`/catalog/selection/${id}`, { method: "DELETE" })),
    }),
    [lines, error],
  );
  return <Selection.Provider value={store}>{children}</Selection.Provider>;
}

const NO_PROJECT = "none";
const pieces = (lines: SelectionLine[]) => {
  const n = lines.reduce((sum, l) => sum + l.quantity, 0);
  return `${n} ${n === 1 ? "item" : "items"}`;
};

/** "Request a quote": adds a product (and its model) to a project, or to the user's own list. */
export function AddToProjectDialog({
  product,
  models,
  open,
  onOpenChange,
}: {
  product: Pick<ProductCard, "id" | "name">;
  models: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { add } = useSelection();
  const { project, projects, refreshList } = useProject();
  const [model, setModel] = useState(""),
    [quantity, setQuantity] = useState(1),
    [target, setTarget] = useState(NO_PROJECT),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  useEffect(() => {
    if (!open) return;
    void refreshList().catch(() => undefined);
    setModel(models[0] ?? "");
    setQuantity(1);
    setNote("");
    setError("");
    setDone(false);
    setTarget(project?.id ?? NO_PROJECT);
  }, [open]);
  async function submit() {
    setBusy(true);
    setError("");
    try {
      await add({ product_id: product.id, model, quantity, project_id: target === NO_PROJECT ? null : target, note });
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="modal catalog-add">
        <DialogHeader>
          <DialogTitle>Add to a project</DialogTitle>
          <DialogDescription>{product.name} is kept in your selection, with the project it is for.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {done ? (
            <p className="catalog-added" role="status">
              Added to your selection.
            </p>
          ) : (
            <>
              {models.length > 0 && (
                <label className="catalog-field">
                  <span>Model</span>
                  <Select
                    aria-label="Model"
                    value={model}
                    onValueChange={setModel}
                    options={models.map((m) => ({ value: m, label: m }))}
                  />
                </label>
              )}
              <label className="catalog-field">
                <span>Project</span>
                <Select
                  aria-label="Project"
                  value={target}
                  onValueChange={setTarget}
                  options={[
                    { value: NO_PROJECT, label: "No project yet (my list)" },
                    ...projects.map((p) => ({ value: p.id, label: p.name })),
                  ]}
                />
              </label>
              <label className="catalog-field">
                <span>Quantity</span>
                <span className="catalog-qty">
                  <Button type="button" variant="outline" size="icon-sm" aria-label="Less" onClick={() => setQuantity((q) => Math.max(1, q - 1))}>
                    <Minus size={14} />
                  </Button>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    aria-label="Quantity"
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Math.min(100000, Math.floor(Number(e.target.value)) || 1)))}
                  />
                  <Button type="button" variant="outline" size="icon-sm" aria-label="More" onClick={() => setQuantity((q) => Math.min(100000, q + 1))}>
                    <Plus size={14} />
                  </Button>
                </span>
              </label>
              <label className="catalog-field">
                <span>Note</span>
                <Textarea aria-label="Note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {done ? "Close" : "Cancel"}
          </Button>
          {!done && (
            <Button disabled={busy} onClick={() => void submit()}>
              {busy ? "Adding…" : "Add"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The selection: what was picked, by project, with the quantity of each line. */
export function SelectionDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { lines, remove, update, error } = useSelection();
  const [failure, setFailure] = useState("");
  const groups = useMemo(() => {
    const map = new Map<string, { name: string; lines: SelectionLine[] }>();
    for (const line of lines) {
      const id = line.project?.id ?? NO_PROJECT;
      const group = map.get(id) ?? { name: line.project?.name ?? "My list (no project)", lines: [] };
      group.lines.push(line);
      map.set(id, group);
    }
    return [...map.entries()];
  }, [lines]);
  const run = useCallback(async (action: () => Promise<void>) => {
    setFailure("");
    try {
      await action();
    } catch (e) {
      setFailure((e as Error).message);
    }
  }, []);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="modal catalog-selection">
        <DialogHeader>
          <DialogTitle>My selection</DialogTitle>
          <DialogDescription>The products you picked to quote, by project.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {(failure || error) && (
            <p className="form-error" role="alert">
              {failure || error}
            </p>
          )}
          {!lines.length && <p className="catalog-empty">Nothing yet. Open a product and choose “Add to a project”.</p>}
          {groups.map(([id, group]) => (
            <section key={id} className="catalog-selection-group">
              <h3>
                {group.name}
                <small> · {pieces(group.lines)}</small>
              </h3>
              <ul>
                {group.lines.map((line) => (
                  <li key={line.id}>
                    <span className="catalog-selection-thumb">{line.product?.cover && <CatalogImage fileId={line.product.cover} alt="" />}</span>
                    <span className="catalog-selection-name">
                      {line.product ? (
                        <Link to={`/solution-browser/p/${line.product.slug}`} onClick={() => onOpenChange(false)}>
                          {line.product.name}
                        </Link>
                      ) : (
                        "Removed product"
                      )}
                      {line.model && <small>{line.model}</small>}
                      {line.note && <small>{line.note}</small>}
                    </span>
                    <span className="catalog-qty">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label={`Less ${line.product?.name ?? ""}`}
                        disabled={line.quantity <= 1}
                        onClick={() => void run(() => update(line.id, { model: line.model, quantity: line.quantity - 1, note: line.note }))}
                      >
                        <Minus size={12} />
                      </Button>
                      <strong>{line.quantity}</strong>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label={`More ${line.product?.name ?? ""}`}
                        onClick={() => void run(() => update(line.id, { model: line.model, quantity: line.quantity + 1, note: line.note }))}
                      >
                        <Plus size={12} />
                      </Button>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${line.product?.name ?? "line"}`}
                      onClick={() => void run(() => remove(line.id))}
                    >
                      <Trash2 size={15} />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The button of the header: how many lines are picked. */
export function SelectionButton({ onClick }: { onClick: () => void }) {
  const { lines } = useSelection();
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <Button variant="outline" size="sm" onClick={onClick} className="catalog-selection-button">
      <ListChecks size={15} /> My selection
      {count > 0 && <span className="catalog-count">{count}</span>}
    </Button>
  );
}
