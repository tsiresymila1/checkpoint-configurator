import { Menu } from "lucide-react";
import { Link } from "react-router";
import ThemeSwitch from "@/components/theme-switch";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/features/client-area/language";
import AccountMenu from "@/features/client-area/layout/account-menu";
import ClientBrand from "@/features/client-area/layout/client-brand";

export default function ClientAppbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { t, language, setLanguage } = useLanguage();
  const other = language === "fr" ? "en" : "fr";
  return (
    <header className="app-header studio-appbar">
      <Button variant="ghost" size="icon" className="tools-menu-button" aria-label={t("Open the menu")} onClick={onOpenMenu}>
        <Menu size={20} />
      </Button>
      <Link className="brand mobile-app-brand" to="/my">
        <ClientBrand inverse={false} />
      </Link>
      <div className="header-actions">
        <Button variant="ghost" lang={other} aria-label={other === "fr" ? "Français" : "English"} onClick={() => setLanguage(other)}>
          {other.toUpperCase()}
        </Button>
        <ThemeSwitch t={t} />
        <AccountMenu />
      </div>
    </header>
  );
}
