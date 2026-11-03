import { useProject } from "@/features/projects/project-provider";
import { useAuth } from "@/features/auth/auth-provider";
import CpgBrand from "@/components/cpg-brand";
import { Link, NavLink, useLocation } from "react-router";
import {
  Boxes,
  CircleHelp,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Plug,
  Users,
  Warehouse,
  MessageSquare,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
type Props = {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggle: () => void;
  onMobileOpenChange: (open: boolean) => void;
  admin: boolean;
};
export default function ToolsSidebar(p: Props) {
  const { pathname } = useLocation();
  const { project } = useProject();
  const { user } = useAuth();
  const allowed = (tool: "configurator" | "pallet" | "chat") =>
    user?.role === "admin" || user?.tools.includes(tool);
  function content(compact: boolean, mobile = false) {
    const item = (
      label: string,
      to: string,
      icon: React.ReactNode,
      subtitle?: string,
    ) => (
      <Tooltip>
        <TooltipTrigger asChild>
          <NavLink
            to={
              project && ["/configurator", "/pallet-calculator"].includes(to)
                ? `/workspaces/${project.id}${to}`
                : to
            }
            className={`tool-nav-item ${pathname === to || pathname.endsWith(to) || (to === "/workspaces" && pathname.startsWith("/workspaces/")) ? "is-active" : ""}`}
            onClick={() => p.onMobileOpenChange(false)}
          >
            {icon}
            <span className="tool-nav-label">
              {label}
              {subtitle && <small>{subtitle}</small>}
            </span>
          </NavLink>
        </TooltipTrigger>
        {compact && <TooltipContent side="right">{label}</TooltipContent>}
      </Tooltip>
    );
    return (
      <TooltipProvider delayDuration={200}>
        <Link
          to="/workspaces"
          className="sidebar-brand"
          aria-label="CPG Studio workspaces"
          onClick={() => p.onMobileOpenChange(false)}
        >
          <CpgBrand inverse />
        </Link>
        <div className="tools-sidebar-heading">
          <span className="tool-nav-label">Navigation</span>
          <Button
            variant="ghost"
            size="icon"
            className="sidebar-toggle"
            aria-label={
              mobile
                ? "Close navigation"
                : compact
                  ? "Expand sidebar"
                  : "Collapse sidebar"
            }
            aria-expanded={!compact}
            onClick={mobile ? () => p.onMobileOpenChange(false) : p.onToggle}
          >
            {mobile ? (
              <X size={18} />
            ) : compact ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
          </Button>
        </div>
        <nav aria-label="Navigation">
          {item("Workspaces", "/workspaces", <FolderOpen size={18} />)}
          {project && pathname.startsWith(`/workspaces/${project.id}/`) && (
            <div className="workspace-tool-nav">
              <p className="tool-nav-label">{project.name}</p>
              {allowed("configurator") &&
                item(
                  "Configurator",
                  "/configurator",
                  <Warehouse size={18} />,
                  "Building, storage and operations",
                )}
              {allowed("pallet") &&
                item(
                  "Pallet calculator",
                  "/pallet-calculator",
                  <Boxes size={18} />,
                  "Products and pallet loads",
                )}
            </div>
          )}
        </nav>
        <nav className="tool-utilities" aria-label="General">
          {allowed("chat") &&
            item(
              "Chat",
              "/chat",
              <MessageSquare size={18} />,
              "Zoho and connected services",
            )}
          {p.admin && item("Users", "/users", <Users size={18} />)}
          {p.admin &&
            item("Connections", "/admin/connections", <Plug size={18} />)}
          {item("My profile", "/profile", <Settings2 size={18} />)}
          {item("Help", "/help", <CircleHelp size={18} />)}
        </nav>
      </TooltipProvider>
    );
  }
  return (
    <>
      <aside
        className={`tools-sidebar ${p.collapsed ? "is-collapsed" : ""}`}
        aria-label="Application sidebar"
      >
        {content(p.collapsed)}
      </aside>
      <Dialog open={p.mobileOpen} onOpenChange={p.onMobileOpenChange}>
        <DialogContent
          className="tools-mobile-drawer"
          showCloseButton={false}
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">Tools navigation</DialogTitle>
          {content(false, true)}
        </DialogContent>
      </Dialog>
    </>
  );
}
