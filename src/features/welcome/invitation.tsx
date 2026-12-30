import { useEffect, useState } from "react";
import { api, json } from "@/api";
import { useLanguage } from "@/features/client-area/language";
import { LinkButton } from "@/features/client-area/ui/links";
import PageForm from "@/features/client-area/ui/page-form";

type Person = { name: string; email: string };

/** The person chooses a password, once, and can then sign in. */
export default function Invitation({ token }: { token: string }) {
  const { t } = useLanguage();
  const [person, setPerson] = useState<Person | null>();
  const [done, setDone] = useState(false);
  useEffect(() => {
    api<Person>("/invitations/open", json({ token })).then(setPerson, () => setPerson(null));
  }, [token]);

  if (person === undefined) return <p role="status">{t("Loading")}...</p>;
  if (person === null || done)
    return (
      <Message
        title={done ? "Your access is ready" : "This link is no longer valid"}
        text={
          done
            ? "Sign in with your email and the password you have just chosen."
            : "It was already used or has expired. Ask your Checkpoint contact for a new one."
        }
      />
    );

  async function choose({ password, repeated }: Record<string, string>) {
    if (password !== repeated) throw new Error("The two passwords are different.");
    await api("/invitations/password", json({ token, password }));
    setDone(true);
  }
  return (
    <>
      <h1 className="mb-2 text-2xl!">{t("Welcome, {name}", { name: person.name.split(" ")[0] })}</h1>
      <p className="mb-4 text-muted-foreground">{t("Choose a password for {email}.", { email: person.email })}</p>
      <PageForm
        submit="Create my access"
        fields={[
          { name: "password", label: "New password (12 characters at least)", type: "new-password", required: true },
          { name: "repeated", label: "Repeat password", type: "new-password", required: true },
        ]}
        onSubmit={choose}
      />
    </>
  );
}

function Message({ title, text }: { title: string; text: string }) {
  const { t } = useLanguage();
  return (
    <>
      <h1 className="mb-2 text-2xl!">{t(title)}</h1>
      <p className="mb-6 text-muted-foreground">{t(text)}</p>
      <LinkButton to="/portal/login">{t("Go to sign in")}</LinkButton>
    </>
  );
}
