import { ChevronDown, LogOut, UserRound } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useNavigate } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { useLanguage } from "@/features/client-area/language";

export default function AccountMenu() {
  const { user, signOut } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={t("Account menu")}
        className="account-trigger"
      >
        <span className="person-avatar">{user!.name.charAt(0)}</span>
        <ChevronDown size={14} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="row-menu" align="end" sideOffset={6}>
          <DropdownMenu.Label>{user!.name}</DropdownMenu.Label>
          <DropdownMenu.Item onSelect={() => navigate("/my/account")}>
            <UserRound size={16} /> {t("My account")}
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => void signOut()}>
            <LogOut size={16} /> {t("Sign out")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
