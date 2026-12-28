import { useState, type FormEvent } from "react";
import { api, json } from "@/api";
import { FormField, type Field } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { useLanguage } from "@/features/client-area/language";
import Panel from "@/features/jobs/page/panel";

export default function AccountPage() {
  const { user, updateProfile } = useAuth();
  const { t } = useLanguage();
  const changePassword = (values: Record<string, string>) => api("/auth/password", json(values));
  return (
    <>
      <h1 className="m-0">{t("My account")}</h1>
      <p className="mt-2 text-muted-foreground">{user!.email}</p>
      <div className="mt-9 grid items-start gap-11 md:grid-cols-2">
        <Form
          title="Full name"
          submitLabel="Save name"
          done="Name saved."
          fields={[{ name: "name", label: "Full name", value: user!.name, required: true }]}
          onSubmit={({ name }) => updateProfile(name)}
        />
        <Form
          title="Password"
          submitLabel="Change password"
          done="Password changed. Your other devices are signed out."
          fields={[
            { name: "current_password", label: "Current password", type: "password", required: true },
            { name: "new_password", label: "New password (12 characters at least)", type: "new-password", required: true },
          ]}
          onSubmit={changePassword}
        />
      </div>
    </>
  );
}

type Props = {
  title: string;
  submitLabel: string;
  done: string;
  fields: Field[];
  onSubmit: (values: Record<string, string>) => Promise<unknown>;
};

function Form({ title, submitLabel, done, fields, onSubmit }: Props) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState({ text: "", failed: false });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setAnswer({ text: "", failed: false });
    try {
      await onSubmit(Object.fromEntries(new FormData(form)) as Record<string, string>);
      if (fields.length > 1) form.reset();
      setAnswer({ text: done, failed: false });
    } catch (reason) {
      setAnswer({ text: (reason as Error).message, failed: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={t(title)}>
      <form onSubmit={submit} className="mt-5 grid justify-items-stretch gap-4">
        {fields.map((field) => (
          <FormField key={field.name} {...field} label={t(field.label)} />
        ))}
        <Button disabled={busy} className="h-10 justify-self-start">
          {t(submitLabel)}
        </Button>
        <p role="status" className={answer.failed ? "form-error" : "text-sm"}>{t(answer.text)}</p>
      </form>
    </Panel>
  );
}
