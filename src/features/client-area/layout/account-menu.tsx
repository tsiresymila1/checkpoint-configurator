import { LogOut, UserRound } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { useLanguage } from "@/features/client-area/language";
import { ROLE_NAMES } from "@/features/client-area/roles";
import ConfirmWindow from "@/features/client-area/ui/confirm-window";

const ITEM = "flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm outline-none data-[highlighted]:bg-accent";

export default function AccountMenu() {
  const { user, signOut } = useAuth();
  const { t } = useLanguage();
  const [asking, setAsking] = useState(false);
  const navigate = useNavigate();
  const { name, email, role } = user!;
  const initials = name.split(" ").map((word) => word[0]).join("").slice(0, 2);
  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger aria-label={t("Account menu")} className="flex items-center gap-2.5 rounded-lg px-2 py-1 text-left hover:bg-muted aria-expanded:bg-muted">
          <span className="grid size-8.5 place-items-center rounded-full bg-brand-aqua text-xs font-semibold text-[#06201d]">{initials}</span>
          <span className="leading-tight max-md:hidden">
            <span className="block text-sm font-medium">{name}</span>
            <span className="block text-[11px] text-muted-foreground">{t(ROLE_NAMES[role])}</span>
          </span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-60 rounded-lg border border-border bg-card p-1 shadow-md">
            <DropdownMenu.Label className="border-b border-border px-2 pt-1.5 pb-2.5 text-xs text-muted-foreground">
              <span className="block text-sm font-medium text-foreground">{name}</span>
              <span className="block break-all">{email}</span>
              <span className="block">{t(ROLE_NAMES[role])}</span>
            </DropdownMenu.Label>
            <DropdownMenu.Item onSelect={() => navigate("/my/account")} className={`mt-1 ${ITEM}`}>
              <UserRound size={16} /> {t("My account")}
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={() => setAsking(true)} className={ITEM}>
              <LogOut size={16} /> {t("Sign out")}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {asking && (
        <ConfirmWindow
          title="Sign out?"
          text="You will need your email and password to open the portal again."
          confirm="Sign out"
          onConfirm={signOut}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}
