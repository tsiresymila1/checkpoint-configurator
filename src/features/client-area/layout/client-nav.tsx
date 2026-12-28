import { FileText, FolderOpen, House, Settings2, type LucideIcon } from "lucide-react";
import { NavLink } from "react-router";
import { useLanguage } from "@/features/client-area/language";

type Page = { to: string; label: string; icon: LucideIcon };

const PAGES: Page[] = [
  { to: "/my", label: "Overview", icon: House },
  { to: "/my/projects", label: "Projects", icon: FolderOpen },
  { to: "/my/documents", label: "Documents", icon: FileText },
];
const ACCOUNT: Page = { to: "/my/account", label: "My account", icon: Settings2 };

type Props = { compact?: boolean; onNavigate?: () => void };

export default function ClientNav({ compact, onNavigate }: Props) {
  const { t } = useLanguage();
  const link = ({ to, label, icon: Icon }: Page) => (
    <NavLink
      key={to}
      to={to}
      end={to === "/my"}
      title={compact ? t(label) : undefined}
      aria-label={t(label)}
      onClick={onNavigate}
      className={({ isActive }) => `tool-nav-item ${isActive ? "is-active" : ""}`}
    >
      <Icon size={18} aria-hidden />
      <span className="tool-nav-label">{t(label)}</span>
    </NavLink>
  );
  return (
    <>
      <nav aria-label={t("Menu")}>{PAGES.map(link)}</nav>
      <nav className="tool-utilities" aria-label={t("My account")}>{link(ACCOUNT)}</nav>
    </>
  );
}
