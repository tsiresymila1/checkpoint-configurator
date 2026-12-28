import { useProject } from "@/features/projects/project-provider";
import { useAuth } from "@/features/auth/auth-provider";
import CpgBrand from "@/components/cpg-brand";
import { Fragment, useEffect, useState } from "react";
import { api } from "@/api";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import ProjectPickerDialog from "@/components/project-picker-dialog";
import { SOON_TOOLS } from "@/features/coming-soon/tools";
import {
  Boxes,
  BriefcaseBusiness,
  Building2,
  ChartColumn,
  LayoutGrid,
  PackageOpen,
  Store,
  CircleHelp,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  History,
  Inbox,
  UserRoundCheck,
  Plug,
  Users,
  Warehouse,
  Sparkles,
  X,
  MapPinned,
  Blocks,
} from "lucide-react";
import InboxCount from "@/features/jobs/inbox/inbox-count";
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
  const { pathname, search } = useLocation();
  const { project } = useProject();
  const { user } = useAuth();
  const navigate = useNavigate();
  // The tool waiting for a project to be chosen (the tools of a project ask which one on entry).
  const [picking, setPicking] = useState<{
    label: string;
    to: string;
    zohoOnly: boolean;
  } | null>(null);
  const inSolutions = pathname.startsWith("/solution-browser");
  const managingCatalog = pathname.startsWith("/solution-browser/manage");
  const onConfigurator = pathname.endsWith("/configurator");
  const budgetStepActive =
    new URLSearchParams(search).get("step") === "budget";
  const insideProject =
    /^\/workspaces\/[^/]+\/(?:configurator|system-configurator|pallet-calculator|data-analysis)$/.test(pathname);
  // The older client portal is a separate site: only shown where this server is linked to it.
  const [portalLinked, setPortalLinked] = useState(false);
  useEffect(() => {
    if (p.admin)
      api<{ configured: boolean }>("/portal/status").then((s) => setPortalLinked(s.configured), () => undefined);
  }, [p.admin]);
  const allowed = (tool: "configurator" | "pallet" | "chat" | "analysis" | "catalog") =>
    user?.role === "admin" || user?.tools.includes(tool);
  function content(compact: boolean, mobile = false) {
    const item = (
      label: string,
      to: string,
      icon: React.ReactNode,
      needsProject?: { zohoOnly?: boolean },
      soon = false,
      extra: { active?: boolean; className?: string; after?: React.ReactNode } = {},
    ) => {
      // Links may carry a query string (e.g. Budget Hub opens the Budget step).
      // Match and prefix only the path part; keep the query when switching to a workspace URL.
      const [toPath, toSearch] = to.split("?");
      const suffix = toSearch ? `?${toSearch}` : "";
      const target =
        project &&
        ["/configurator", "/system-configurator", "/pallet-calculator", "/data-analysis"].includes(toPath)
          ? `/workspaces/${project.id}${toPath}${suffix}`
          : to;
      const isActive = pathname === toPath || pathname.endsWith(toPath);
      // A tool asks for a project outside of one, and when the open one cannot be used by it.
      const mustPick =
        needsProject &&
        (!insideProject || (needsProject.zohoOnly && !project?.zoho_link));
      return mustPick ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className={`tool-nav-item ${extra.active ?? isActive ? "is-active" : ""}`}
              onClick={() => {
                p.onMobileOpenChange(false);
                setPicking({ label, to, zohoOnly: !!needsProject.zohoOnly });
              }}
            >
              {icon}
              <span className="tool-nav-label">{label}</span>
            </button>
          </TooltipTrigger>
          {compact && <TooltipContent side="right">{label}</TooltipContent>}
        </Tooltip>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <NavLink
              to={target}
              className={`tool-nav-item ${extra.className ?? ""} ${extra.active ?? isActive ? "is-active" : ""}`}
              onClick={() => p.onMobileOpenChange(false)}
            >
              {icon}
              <span className="tool-nav-label">{label}</span>
              {extra.after}
              {soon && <small className="tool-nav-soon tool-nav-label">Soon</small>}
            </NavLink>
          </TooltipTrigger>
          {compact && <TooltipContent side="right">{label}</TooltipContent>}
        </Tooltip>
      );
    };
    return (
      <TooltipProvider delayDuration={200}>
        <Link
          to="/workspaces"
          className="sidebar-brand"
          aria-label="CPG Studio designs"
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
          {item("Projects", "/projects", <BriefcaseBusiness size={18} />, undefined, false, {
            active: pathname.startsWith("/projects"),
          })}
          {item("Client inbox", "/inbox", <Inbox size={18} />, undefined, false, { after: <InboxCount /> })}
          {item("Designs", "/workspaces", <FolderOpen size={18} />)}
        </nav>
        {/* The tools are all at the same level: the ones of a project open it. */}
        <nav className="tool-nav-group" aria-label="Tools">
          <p className="tool-nav-section tool-nav-label">Tools</p>
          {allowed("analysis") &&
            item("Data & Operation Analysis", "/data-analysis", <ChartColumn size={18} />, { zohoOnly: true })}
          {allowed("pallet") &&
            item("SKU Wizard", "/pallet-calculator", <Boxes size={18} />, {})}
          {allowed("configurator") &&
            item("System Configurator", "/system-configurator", <Blocks size={18} />, {})}
          {allowed("configurator") &&
            item("WH Wizard", "/configurator", <Warehouse size={18} />, {}, false, {
              active: onConfigurator && !budgetStepActive,
            })}
          {item("Solution Browser", "/solution-browser", <LayoutGrid size={18} />, undefined, false, {
            active: false,
            className: inSolutions ? "is-parent" : "",
          })}
          <div className="tool-nav-sub" role="group" aria-label="Solution Browser">
            {item("Browse", "/solution-browser", <Store size={16} />, undefined, false, {
              active: inSolutions && !managingCatalog,
              className: "is-sub",
            })}
            {allowed("catalog") &&
              item("Catalog", "/solution-browser/manage", <PackageOpen size={16} />, undefined, false, {
                active: managingCatalog,
                className: "is-sub",
              })}
          </div>
          {/* Announced tools: their page says they are coming soon. */}
          {SOON_TOOLS.map((tool) => (
            <Fragment key={tool.path}>
              {item(tool.label, tool.path, <tool.icon size={18} />, undefined, true)}
            </Fragment>
          ))}
        </nav>
        <nav className="tool-utilities" aria-label="General">
          {/* GeoView is not a sales or presentation tool: it sits with the general ones, next to Chat. */}
          {allowed("chat") &&
            item("CPG GeoView", "/geoview", <MapPinned size={18} />)}
          {portalLinked && item("Client portal", "/client-portal", <Building2 size={18} />)}
          {allowed("chat") &&
            item("Chat", "/chat", <Sparkles size={18} />)}
          {p.admin && item("Users", "/users", <Users size={18} />)}
          {p.admin && item("Client accounts", "/accounts", <UserRoundCheck size={18} />)}
          {p.admin && item("Activity", "/activity", <History size={18} />)}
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
      <ProjectPickerDialog
        open={!!picking}
        tool={picking?.label ?? ""}
        zohoOnly={!!picking?.zohoOnly}
        onOpenChange={(open) => !open && setPicking(null)}
        onPick={(id) => picking && navigate(`/workspaces/${id}${picking.to}`)}
      />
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
