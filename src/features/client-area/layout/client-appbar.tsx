import { Menu } from "lucide-react";
import ThemeSwitch from "@/components/theme-switch";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/features/client-area/language";
import AccountMenu from "@/features/client-area/layout/account-menu";
import LanguageSwitch from "@/features/client-area/layout/language-switch";

export default function ClientAppbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { t } = useLanguage();
  return (
    <header className="flex items-center gap-1 border-b border-border bg-card px-4 py-2 md:px-8">
      <Button variant="ghost" size="icon-lg" className="lg:hidden" aria-label={t("Open the menu")} onClick={onOpenMenu}>
        <Menu className="size-5" />
      </Button>
      <div className="ml-auto flex items-center gap-1">
        <LanguageSwitch />
        <ThemeSwitch t={t} />
        <AccountMenu />
      </div>
    </header>
  );
}
