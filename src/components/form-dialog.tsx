import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField, type Field } from "@/components/form-field";

export type FormValues = Record<string, string>;

type Props = {
  title: string;
  description?: string;
  /** Not given yet while its choices are loading. */
  fields?: Field[];
  submitLabel: string;
  onSubmit: (values: FormValues) => Promise<unknown>;
  onClose: () => void;
};

/** A form in a window. Show it only while it is needed: it closes itself once the save has worked. */
export default function FormDialog({ title, description, fields, submitLabel, onSubmit, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as FormValues;
    const empty = fields?.find((field) => field.required && !values[field.name]?.trim());
    if (empty) return setError(`${empty.label} is empty.`);
    setBusy(true);
    setError("");
    try {
      await onSubmit(values);
      onClose();
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? "" : "sr-only"}>{description ?? title}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <DialogBody className="grid gap-4">
            {!fields && <p role="status">Loading...</p>}
            {fields?.map((field) => (
              <FormField key={field.name} {...field} />
            ))}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={busy || !fields}>{busy ? "Saving..." : submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
