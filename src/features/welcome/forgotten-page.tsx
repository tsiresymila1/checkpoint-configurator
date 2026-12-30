import { useState } from "react";
import { api, json } from "@/api";
import { LanguageProvider, useLanguage } from "@/features/client-area/language";
import { LinkButton } from "@/features/client-area/ui/links";
import PageForm from "@/features/client-area/ui/page-form";
import WelcomeFrame from "@/features/welcome/welcome-frame";

/** Asks for a new password by email. The answer never says if the address has an account. */
export default function ForgottenPage() {
  return (
    <LanguageProvider>
      <WelcomeFrame>
        <Forgotten />
      </WelcomeFrame>
    </LanguageProvider>
  );
}

function Forgotten() {
  const { t } = useLanguage();
  const [sent, setSent] = useState(false);
  async function ask({ email }: Record<string, string>) {
    await api("/invitations/forgotten", json({ email }));
    setSent(true);
  }
  return (
    <>
      <h1 className="mb-2 text-2xl!">{t(sent ? "Look at your email" : "Forgotten password")}</h1>
      <p className="mb-6 text-muted-foreground">
        {t(
          sent
            ? "If this address has an access, a link to choose a new password is on its way."
            : "Enter your email. We send you a link to choose a new password.",
        )}
      </p>
      {sent ? (
        <LinkButton to="/portal/login">{t("Go to sign in")}</LinkButton>
      ) : (
        <PageForm submit="Send the link" fields={[{ name: "email", label: "Email", type: "email", required: true }]} onSubmit={ask} />
      )}
    </>
  );
}
