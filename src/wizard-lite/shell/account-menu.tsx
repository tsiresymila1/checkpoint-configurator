import { useState } from "react";
import { Link } from "react-router";
import { LogOut, PanelsTopLeft } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { isStaff, useAuth } from "@/features/auth/auth-provider";

/** Who is signed in. `leaving` saves what is open before the sign-out. */
export default function AccountMenu({ leaving }: { leaving?: () => Promise<unknown> }) {
  const { user, signOut } = useAuth(),
    [busy, setBusy] = useState(false);
  if (!user) return null;
  const out = async () => {
    setBusy(true);
    try { await leaving?.(); await signOut(); } finally { setBusy(false); }
  };
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="wl-account" aria-label="Account" disabled={busy}>
        {user.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="row-menu" align="end" sideOffset={8}>
          <DropdownMenu.Label><b>{user.name}</b><br />{user.email}</DropdownMenu.Label>
          {isStaff(user) && <DropdownMenu.Item asChild><Link to="/workspaces"><PanelsTopLeft size={16} /> CPG Studio</Link></DropdownMenu.Item>}
          <DropdownMenu.Item onSelect={() => void out()}><LogOut size={16} /> Sign out</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
