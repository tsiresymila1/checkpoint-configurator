import { useState, type FormEvent, type ReactNode } from "react";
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
import { cn } from "@/lib/utils";

export type FormValues = Record<string, string>;

type Props = {
  title: string;
  description?: string;
  /** Not given yet while its choices are loading. */
  fields?: Field[];
  submitLabel: string;
  /** Shown above the fields: choices that change them. */
  children?: ReactNode;
  /** When it changes, the fields start again from their values. */
  fieldsKey?: string;
  /** A larger window, with the fields on two columns. */
  wide?: boolean;
  /** Shown instead of "Saving..." when a save takes time. */
  progress?: string;
  onSubmit: (values: FormValues, form: FormData) => Promise<unknown>;
  onClose: () => void;
};

/** A form in a window. Show it only while it is needed: it closes itself once the save has worked. */
export default function FormDialog(props: Props) {
  const { title, description, fields, submitLabel, children, fieldsKey, wide, progress, onSubmit, onClose } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form) as FormValues;
    const empty = fields?.find((field) => field.required && field.type !== "file" && !values[field.name]?.trim());
    if (empty) return setError(`${empty.label} is empty.`);
    setBusy(true);
    setError("");
    try {
      await onSubmit(values, form);
      onClose();
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className={cn("flex max-h-[calc(100dvh-32px)] flex-col", wide && "sm:max-w-[820px]")}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? "" : "sr-only"}>{description ?? title}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-col">
          <DialogBody className="grid gap-4">
            {!fields && <p role="status">Loading...</p>}
            {children}
            <div key={fieldsKey} className={wide ? "grid items-start gap-4 sm:grid-cols-2" : "grid gap-4"}>
              {fields?.map((field) => (
                <FormField key={field.name} {...field} />
              ))}
            </div>
            {busy && progress && <p role="status" className="break-words text-sm text-muted-foreground">{progress}</p>}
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
            <Button disabled={busy || !fields?.length}>{busy ? "Saving..." : submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
