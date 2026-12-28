import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { allAccounts, linkAddress, openAs, type Account, type PrivateLink } from "@/features/accounts/account-api";
import AccountForm from "@/features/accounts/account-form";
import AccountTable from "@/features/accounts/account-table";
import { useAuth } from "@/features/auth/auth-provider";
import { matches } from "@/features/client-area/search";
import LinkWindow from "@/features/client-area/team/link-window";
import { Pagination, useTablePage } from "@/features/tables/pagination";

type Open = { kind: "invite" } | { kind: "edit"; account: Account } | { kind: "link"; address: string };

/** The people outside Checkpoint who can sign in: clients, suppliers and subcontractors. */
export default function AccountsPage() {
  const isAdmin = useAuth().user?.role === "admin";
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Open>();
  const fail = (reason: Error) => setError(reason.message);
  const load = () => void allAccounts.list().then(setAccounts, fail);
  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin]);
  const found = accounts.filter(({ name, email, company }) => matches(search, name, email, company));
  const pagination = useTablePage(found, search);
  if (!isAdmin) return <Navigate to="/projects" replace />;

  function showLink(link: PrivateLink) {
    setOpen({ kind: "link", address: linkAddress(link) });
    load();
  }
  return (
    <div className="workspace-page">
      <div className="workspace-page-title">
        <div>
          <h1>Client accounts</h1>
          <p>Clients, suppliers and subcontractors, and the projects each one can open.</p>
        </div>
        <Button onClick={() => setOpen({ kind: "invite" })}>
          <Plus /> Invite a person
        </Button>
      </div>
      <Input
        type="search"
        aria-label="Search accounts"
        placeholder="Search a name, email or company..."
        className="mb-4 max-w-md"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {error && <p className="message error" role="alert">{error}</p>}
      <AccountTable
        accounts={pagination.visible}
        onEdit={(account) => setOpen({ kind: "edit", account })}
        onLink={(account) => void allAccounts.newLink(account.id).then(showLink, fail)}
        onOpenAs={(account) => void openAs(account.id).catch(fail)}
      />
      <Pagination label="Accounts" total={found.length} {...pagination} />
      {(open?.kind === "invite" || open?.kind === "edit") && (
        <AccountForm
          account={open.kind === "edit" ? open.account : undefined}
          onInvited={showLink}
          onUpdated={setAccounts}
          onClose={() => setOpen((now) => (now === open ? undefined : now))}
        />
      )}
      {open?.kind === "link" && <LinkWindow address={open.address} onClose={() => setOpen(undefined)} />}
    </div>
  );
}
