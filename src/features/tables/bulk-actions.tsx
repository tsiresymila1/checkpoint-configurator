import { useState } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
export default function BulkActions({
  count,
  names,
  busy,
  onDelete,
  onShare,
  onClear,
  description,
}: {
  count: number;
  names: string[];
  busy: boolean;
  onDelete: () => Promise<void>;
  onShare?: (email: string) => Promise<void>;
  onClear: () => void;
  description: string;
}) {
  const [mode, setMode] = useState<"delete" | "share" | null>(null),
    [email, setEmail] = useState(""),
    [error, setError] = useState("");
  if (!count) return null;
  async function act(action: () => Promise<void>) {
    setError("");
    try {
      await action();
      setMode(null);
      onClear();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="bulk-actions">
      <strong>{count} selected</strong>
      {onShare && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setError("");
            setMode("share");
          }}
        >
          Share selected
        </Button>
      )}
      <Button
        variant="outline"
        disabled={busy}
        onClick={() => {
          setError("");
          setMode("delete");
        }}
      >
        Delete selected
      </Button>
      <Button variant="ghost" disabled={busy} onClick={onClear}>
        Clear selection
      </Button>
      <ConfirmDialog
        open={mode === "delete"}
        onOpenChange={(v) => {
          if (!v && !busy) setMode(null);
        }}
        title={`Delete ${count} selected items?`}
        description={`${names.join(", ")}. ${description}`}
        confirmLabel="Delete selected"
        destructive
        busy={busy}
        error={error}
        onConfirm={() => void act(onDelete)}
      />
      <Dialog
        open={mode === "share"}
        onOpenChange={(v) => {
          if (!v && !busy) setMode(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share {count} workspaces</DialogTitle>
            <DialogDescription>
              {names.join(", ")}. Add an existing user as an editor to each
              selected workspace.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <form
              id="dialog-form-bulk-actions-0"
              onSubmit={(e) => {
                e.preventDefault();
                if (onShare) void act(() => onShare(email));
              }}
            >
              <label>
                User email
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {error && <p role="alert">{error}</p>}
            </form>
          </DialogBody>
          <DialogFooter>
            <Button form="dialog-form-bulk-actions-0" disabled={busy}>
              Share selected
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
