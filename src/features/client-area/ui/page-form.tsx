import { useState, type FormEvent } from "react";
import { FormField, type Field } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/features/client-area/language";
import { useNotice } from "@/features/client-area/ui/notice";

type Props = {
  submit: string;
  /** What is said once it worked. */
  done?: string;
  fields: Field[];
  onSubmit: (values: Record<string, string>) => Promise<unknown>;
};

/** A form that stays in the page. */
export default function PageForm({ submit, done, fields, onSubmit }: Props) {
  const { t } = useLanguage();
  const notify = useNotice();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      await onSubmit(Object.fromEntries(new FormData(form)) as Record<string, string>);
      form.querySelectorAll<HTMLInputElement>("[type=password]").forEach((input) => (input.value = ""));
      if (done) notify(done);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className="grid gap-4">
      {fields.map((field) => (
        <FormField key={field.name} {...field} label={t(field.label)} />
      ))}
      {error && <p role="alert" className="form-error">{t(error)}</p>}
      <Button size="lg" disabled={busy} className="justify-self-start px-4">{t(busy ? "Please wait…" : submit)}</Button>
    </form>
  );
}
