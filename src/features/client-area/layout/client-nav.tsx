import { Box, Calculator, FileText, Folder, History, Inbox, LayoutDashboard, Play, TriangleAlert, Users, type LucideIcon } from "lucide-react";
import { NavLink } from "react-router";
import { useAuth, type User } from "@/features/auth/auth-provider";
import { useArea } from "@/features/client-area/area";
import type { MyArea } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { isPartner } from "@/features/client-area/roles";

type Page = { to: string; label: string; icon: LucideIcon; count?: number; hidden?: boolean };

/** What each role finds in the menu. */
const pages = (user: User, area: MyArea): Page[] => [
  { to: "/my", label: "Overview", icon: LayoutDashboard },
  { to: "/my/projects", label: "Projects", icon: Folder },
  { to: "/my/documents", label: "Documents", icon: FileText },
  { to: "/my/videos", label: "Videos", icon: Play },
  { to: "/my/models", label: "3D views", icon: Box, hidden: !area.files.some((file) => file.category === "3D models") },
  { to: "/my/history", label: "History", icon: History, hidden: isPartner(user) },
  { to: "/my/issues", label: "Issues", icon: TriangleAlert, count: area.issues.filter((issue) => !issue.resolved).length },
  {
    to: "/my/orders",
    label: "Orders",
    icon: Inbox,
    count: area.orders.filter((order) => order.status === "sent").length,
    hidden: user.role !== "supplier",
  },
  { to: "/my/team", label: "Team", icon: Users, hidden: user.role !== "client_admin" },
  { to: "/wizard-lite", label: "Warehouse Wizard Lite", icon: Calculator, hidden: !user.lite_access },
];

export default function ClientNav({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const shown = pages(user!, useArea()).filter((page) => !page.hidden);
  return (
    <nav aria-label={t("Menu")} className="grid gap-0.5">
      {shown.map(({ to, label, icon: Icon, count }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/my"}
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 opacity-80 hover:bg-white/7 hover:opacity-100 aria-[current=page]:bg-white/12 aria-[current=page]:opacity-100"
        >
          <Icon aria-hidden className="size-4" />
          {t(label)}
          {!!count && (
            <span className="ml-auto rounded-full bg-brand-aqua px-2 text-[11px] font-medium text-[#06201d]">{count}</span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
