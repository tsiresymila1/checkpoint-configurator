import { useState, type FormEvent, type ReactNode } from "react";
import { FormField, type Field } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/features/client-area/language";
import Window from "@/features/client-area/ui/window";

type Props = {
  title: string;
  text?: string;
  fields: Field[];
  submit: string;
  wide?: boolean;
  /** Fields that a simple form does not have. */
  children?: ReactNode;
  onSubmit: (values: Record<string, string>, form: FormData) => Promise<unknown>;
  onClose: () => void;
};

/** A form in a window. It closes itself once the server has accepted. */
export default function ActionWindow({ title, text, fields, submit, wide, children, onSubmit, onClose }: Props) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await onSubmit(Object.fromEntries(form) as Record<string, string>, form);
      onClose();
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  }

  return (
    <Window title={t(title)} text={text && t(text)} width={wide ? "medium" : "small"} onClose={() => !busy && onClose()}>
      <form onSubmit={send} className="grid gap-4">
        {fields.map((field) => (
          <FormField
            key={field.name}
            {...field}
            label={t(field.label)}
            placeholder={field.placeholder && t(field.placeholder)}
            options={field.options?.map((option) => ({ ...option, label: t(option.label) }))}
          />
        ))}
        {children}
        {error && <p role="alert" className="form-error">{t(error)}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="lg" disabled={busy} onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button size="lg" disabled={busy}>
            {t(busy ? "Please wait…" : submit)}
          </Button>
        </div>
      </form>
    </Window>
  );
}
