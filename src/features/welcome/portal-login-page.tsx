import { Link, Navigate, useSearchParams } from "react-router";
import WorkspaceLoader from "@/components/workspace-loader";
import { useAuth } from "@/features/auth/auth-provider";
import { LanguageProvider, useLanguage } from "@/features/client-area/language";
import { NoticeProvider } from "@/features/client-area/ui/notice";
import PageForm from "@/features/client-area/ui/page-form";
import WelcomeFrame from "@/features/welcome/welcome-frame";

/** The entrance of the client portal, for the clients and the partners. Someone of the team continues to CPG Studio. */
export default function PortalLoginPage() {
  const { user, loading, setupRequired } = useAuth();
  const [params] = useSearchParams();
  const next = params.get("next") ?? "";
  if (loading) return <WorkspaceLoader />;
  if (setupRequired) return <Navigate to="/setup" replace />;
  if (user) return <Navigate to={/^\/(my|q)(\/|$)/.test(next) ? next : "/my"} replace />;
  return (
    <LanguageProvider>
      <NoticeProvider>
        <WelcomeFrame>
          <SignIn />
        </WelcomeFrame>
      </NoticeProvider>
    </LanguageProvider>
  );
}

function SignIn() {
  const { t } = useLanguage();
  const { signIn, mailEnabled, error } = useAuth();
  return (
    <>
      <h1 className="mb-2 text-2xl!">{t("Client portal")}</h1>
      <p className="mb-6 text-muted-foreground">{t("Sign in to see your projects and their documents.")}</p>
      {error && <p role="alert" className="form-error">{t(error)}</p>}
      <PageForm
        submit="Sign in"
        fields={[
          { name: "email", label: "Email", type: "email", required: true },
          { name: "password", label: "Password", type: "password", required: true },
        ]}
        onSubmit={({ email, password }) => signIn(email, password)}
      />
      <p className="mt-6 text-sm text-muted-foreground">
        {mailEnabled ? <Link to="/forgotten" className="underline">{t("Forgotten password")}</Link> : t("No access, or a forgotten password? Ask your Checkpoint contact.")}
      </p>
    </>
  );
}
