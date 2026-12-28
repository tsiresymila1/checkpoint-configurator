import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router";
import { api, json } from "@/api";
import WorkspaceLoader from "@/components/workspace-loader";
import { isStaff, useAuth } from "@/features/auth/auth-provider";
import { LanguageProvider, useLanguage } from "@/features/client-area/language";
import { useClientLook } from "@/features/client-area/layout/use-client-look";
import { LinkButton } from "@/features/client-area/ui/links";

type Scanned = { job_id: string; tab: string };

/** The address printed in a QR code. It asks to sign in, then opens the right part of the project. */
export default function ScanPage() {
  const { code = "" } = useParams();
  const { user, loading } = useAuth();
  if (loading) return <WorkspaceLoader />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(`/q/${code}`)}`} replace />;
  return (
    <LanguageProvider>
      <Scan code={code} base={isStaff(user) ? "/projects" : "/my/projects"} />
    </LanguageProvider>
  );
}

function Scan({ code, base }: { code: string; base: string }) {
  const { t } = useLanguage();
  const [scanned, setScanned] = useState<Scanned>();
  const [error, setError] = useState("");
  useClientLook();
  useEffect(() => {
    let current = true;
    // The pause keeps one scan from counting twice when React mounts the page again.
    const timer = setTimeout(
      () =>
        api<Scanned>(`/scans/${encodeURIComponent(code)}`, json({})).then(
          (answer) => current && setScanned(answer),
          (reason: Error) => current && setError(reason.message),
        ),
      0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [code]);
  if (scanned) return <Navigate to={`${base}/${scanned.job_id}?tab=${scanned.tab}`} replace />;
  if (!error) return <WorkspaceLoader />;
  return (
    <main className="grid min-h-screen place-content-center justify-items-center gap-4 px-4 text-center">
      <h1 className="text-2xl!">{t("Page not available")}</h1>
      <p className="text-muted-foreground">{t(error)}</p>
      <LinkButton to="/">{t("Back to my projects")}</LinkButton>
    </main>
  );
}
