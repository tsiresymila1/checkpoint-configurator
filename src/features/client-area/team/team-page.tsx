import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { Button } from "@/components/ui/button";
import { companyAccounts, linkAddress, type Account, type PrivateLink } from "@/features/accounts/account-api";
import { useAuth } from "@/features/auth/auth-provider";
import { useLanguage } from "@/features/client-area/language";
import AccessWindow from "@/features/client-area/team/access-window";
import LinkWindow from "@/features/client-area/team/link-window";
import TeamTable from "@/features/client-area/team/team-table";
import PageHead from "@/features/client-area/ui/page-head";

type Open = { kind: "invite" } | { kind: "edit"; person: Account } | { kind: "link"; address: string };

/** The administrator of a client gives access to colleagues. */
export default function TeamPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [people, setPeople] = useState<Account[]>();
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Open>();
  const fail = (reason: Error) => setError(reason.message);
  const load = () => void companyAccounts.list().then(setPeople, fail);
  useEffect(load, []);
  if (user!.role !== "client_admin") return <Navigate to="/my" replace />;

  function showLink(link: PrivateLink) {
    setOpen({ kind: "link", address: linkAddress(link) });
    load();
  }
  return (
    <>
      <PageHead title="Your team" text="Choose who at your company can see which project.">
        <Button size="lg" className="px-4" onClick={() => setOpen({ kind: "invite" })}>
          <Plus aria-hidden /> {t("Invite a colleague")}
        </Button>
      </PageHead>
      {error && <p role="alert" className="form-error mb-4">{t(error)}</p>}
      {people && (
        <TeamTable
          people={people}
          onEdit={(person) => setOpen({ kind: "edit", person })}
          onLink={(person) => void companyAccounts.newLink(person.id).then(showLink, fail)}
        />
      )}
      {(open?.kind === "invite" || open?.kind === "edit") && (
        <AccessWindow
          person={open.kind === "edit" ? open.person : undefined}
          onInvited={showLink}
          onUpdated={setPeople}
          onClose={() => setOpen((now) => (now === open ? undefined : now))}
        />
      )}
      {open?.kind === "link" && <LinkWindow address={open.address} onClose={() => setOpen(undefined)} />}
    </>
  );
}
