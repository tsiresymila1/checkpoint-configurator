import { useState } from "react";
import { Link } from "react-router";
import { LogOut, PanelsTopLeft } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/button";
import { goBack } from "@/features/accounts/account-api";
import { isStaff, useAuth } from "@/features/auth/auth-provider";

/** Who is signed in. `leaving` saves what is open before the sign-out. */
export default function AccountMenu({ leaving, named }: { leaving?: () => Promise<unknown>; /** With the name beside the initials. */ named?: boolean }) {
  const { user, signOut } = useAuth(),
    [busy, setBusy] = useState(false);
  if (!user) return null;
  const out = async () => {
    setBusy(true);
    try { await leaving?.(); await signOut(); } finally { setBusy(false); }
  };
  // An administrator who sees Lite as this person: always said, with the way back.
  const back = async () => {
    setBusy(true);
    try { await leaving?.(); await goBack(); } finally { setBusy(false); }
  };
  return (
    <>
    {user.opened_by && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void back()} title={`You see Lite as ${user.name}`}>Leave {user.name}'s account</Button>}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={named ? "wl-account-row" : undefined} aria-label="Account" disabled={busy}>
        <span className="wl-account">{user.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span>
        {named && <span className="wl-account-name"><b>{user.name}</b><small>{user.email}</small></span>}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="row-menu" align="end" sideOffset={8}>
          <DropdownMenu.Label><b>{user.name}</b><br />{user.email}</DropdownMenu.Label>
          {isStaff(user) && <DropdownMenu.Item asChild><Link to="/workspaces"><PanelsTopLeft size={16} /> CPG Studio</Link></DropdownMenu.Item>}
          <DropdownMenu.Item onSelect={() => void out()}><LogOut size={16} /> Sign out</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
    </>
  );
}
