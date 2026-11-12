import { useProject } from "@/features/projects/project-provider";
import { useAuth } from "@/features/auth/auth-provider";
import CpgBrand from "@/components/cpg-brand";
import { Link, NavLink, useLocation } from "react-router";
import {
  Boxes,
  ChartColumn,
  CircleHelp,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Plug,
  Users,
  Warehouse,
  Sparkles,
  X,
  MapPinned,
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
  const allowed = (tool: "configurator" | "pallet" | "chat" | "analysis") =>
    user?.role === "admin" || user?.tools.includes(tool);
  function content(compact: boolean, mobile = false) {
    const item = (label: string, to: string, icon: React.ReactNode) => (
      <Tooltip>
        <TooltipTrigger asChild>
          <NavLink
            to={
              project && ["/configurator", "/pallet-calculator", "/data-analysis"].includes(to)
                ? `/workspaces/${project.id}${to}`
                : to
            }
            className={`tool-nav-item ${pathname === to || pathname.endsWith(to) || (to === "/workspaces" && pathname.startsWith("/workspaces/")) ? "is-active" : ""}`}
            onClick={() => p.onMobileOpenChange(false)}
          >
            {icon}
            <span className="tool-nav-label">{label}</span>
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
          aria-label="CPG Studio projects"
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
          {item("Projects", "/workspaces", <FolderOpen size={18} />)}
          {allowed("chat") &&
            item("CPG GeoView", "/geoview", <MapPinned size={18} />)}
          {project && pathname.startsWith(`/workspaces/${project.id}/`) && (
            <div className="workspace-tool-nav">
              <p className="tool-nav-label">{project.name}</p>
              {allowed("pallet") &&
                item("SKU Wizard", "/pallet-calculator", <Boxes size={18} />)}
              {allowed("configurator") &&
                item("WH Wizard", "/configurator", <Warehouse size={18} />)}
              {project.zoho_link &&
                allowed("analysis") &&
                item("Data & Operation Analysis", "/data-analysis", <ChartColumn size={18} />)}
            </div>
          )}
        </nav>
        <nav className="tool-utilities" aria-label="General">
          {allowed("chat") &&
            item("Chat", "/chat", <Sparkles size={18} />)}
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
