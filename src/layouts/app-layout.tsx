import ZohoProjectButton from "@/features/projects/zoho-project-dialog";
import { toolVersion } from "@/lib/version";
import ThemeSwitch from "@/components/theme-switch";
import WorkspaceLoader from "@/components/workspace-loader";
import { Select } from "@/components/ui/select";
import ConfirmDialog from "@/components/confirm-dialog";
import { Popover } from "radix-ui";
import WorkspaceShare from "@/components/workspace-share";
import CpgBrand from "@/components/cpg-brand";
import { useEffect, useState } from "react";
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useNavigation,
} from "react-router";
import {
  LogOut,
  Menu,
  FolderOpen,
  ChevronDown,
  Users,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import ToolsSidebar from "@/components/tools-sidebar";
import { soonTool } from "@/features/coming-soon/tools";
import { isStaff, useAuth } from "@/features/auth/auth-provider";
import {
  ProjectProvider,
  useProject,
} from "@/features/projects/project-provider";
export function ProtectedLayout() {
  const auth = useAuth(),
    location = useLocation();
  if (auth.loading) return <WorkspaceLoader />;
  if (auth.error)
    return (
      <div className="status-page" role="alert">
        <h1>Connection unavailable</h1>
        <p>{auth.error}</p>
        <Button onClick={() => void auth.refresh()}>Retry</Button>
      </div>
    );
  if (!auth.user)
    return (
      <Navigate
        to={
          auth.setupRequired
            ? "/setup"
            : "/login?next=" + encodeURIComponent(location.pathname)
        }
        replace
      />
    );
  if (!isStaff(auth.user) && auth.user.role === "lite_user") return <Navigate to="/wizard-lite" replace />;
  // One application, two entrances: the team in CPG Studio, the clients and the partners in the client area.
  const inClientArea = /^\/my(\/|$)/.test(location.pathname);
  if (!isStaff(auth.user) && inClientArea && !["client_admin", "client_user", "supplier", "subcontractor"].includes(auth.user.role)) return <Navigate to="/wizard-lite" replace />;
  if (isStaff(auth.user) === inClientArea)
    return <Navigate to={inClientArea ? "/projects" : auth.user.lite_access ? "/wizard-lite" : "/my"} replace />;
  if (inClientArea) return <Outlet />;
  const tool = location.pathname.endsWith("/configurator") || location.pathname.endsWith("/system-configurator")
    ? "configurator"
    : location.pathname.endsWith("/pallet-calculator")
      ? "pallet"
      : location.pathname.endsWith("/data-analysis")
        ? "analysis"
        : location.pathname === "/chat" || location.pathname === "/geoview"
          ? "chat"
          : null;
  if (tool && auth.user.role !== "admin" && !auth.user.tools.includes(tool))
    return <Navigate to="/workspaces" replace />;
  return (
    <ProjectProvider key={auth.user.id}>
      <AppLayout />
    </ProjectProvider>
  );
}
function AppLayout() {
  const [collapsed, setCollapsed] = useState(
      () => localStorage.getItem("checkpoint.sidebar.collapsed") === "true",
    ),
    [mobile, setMobile] = useState(false),
    [sharing, setSharing] = useState(false),
    [accountOpen, setAccountOpen] = useState(false),
    [confirmSignOut, setConfirmSignOut] = useState(false),
    [confirmReload, setConfirmReload] = useState(false),
    [logoutError, setLogoutError] = useState("");
  const [error, setError] = useState(""),
    [signingOut, setSigningOut] = useState(false);
  const { user, signOut } = useAuth(),
    {
      project,
      projects,
      busy,
      error: projectError,
      saveStatus,
      select,
      flush,
    } = useProject();
  const navigate = useNavigate(),
    navigation = useNavigation(),
    location = useLocation();
  useEffect(
    () =>
      localStorage.setItem("checkpoint.sidebar.collapsed", String(collapsed)),
    [collapsed],
  );
  useEffect(() => setAccountOpen(false), [location.pathname]);
  const tool =
    soonTool(location.pathname)?.label ??
    (location.pathname.startsWith("/solution-browser/manage")
      ? "Solution Browser · Catalog"
      : location.pathname.startsWith("/solution-browser")
        ? "Solution Browser"
        : null) ??
    (location.pathname === "/chat"
      ? "Chat"
      : location.pathname.startsWith("/projects")
      ? "Projects"
      : location.pathname === "/inbox"
      ? "Client inbox"
      : location.pathname === "/accounts"
      ? "Client accounts"
      : location.pathname === "/activity"
      ? "Activity"
      : location.pathname.endsWith("/pallet-calculator")
        ? "SKU Wizard"
        : location.pathname.endsWith("/system-configurator")
          ? "System Configurator"
          : location.pathname.endsWith("/configurator")
          ? new URLSearchParams(location.search).get("step") === "budget"
            ? "Budget Hub"
            : "WH Wizard"
          : location.pathname.endsWith("/data-analysis")
            ? "Data & Operation Analysis"
            : location.pathname === "/users"
              ? "User management"
              : location.pathname === "/admin/connections"
                ? "Administration / Connections"
                : location.pathname === "/workspaces"
                  ? "Designs"
                  : "My profile");
  // The current design has no place on the lists of projects and designs, nor on the global chat.
  const onList = /^\/(projects(\/|$)|(workspaces|inbox|accounts|activity)$)/.test(location.pathname);
  const showProjectActions = project && location.pathname !== "/chat" && !onList;
  async function logout() {
    setSigningOut(true);
    setLogoutError("");
    try {
      await flush();
      await signOut();
      navigate("/login", { replace: true });
    } catch (e) {
      setLogoutError((e as Error).message);
    } finally {
      setSigningOut(false);
    }
  }
  return (
    <div
      className={`app-shell tools-layout ${collapsed ? "sidebar-collapsed" : ""}`}
    >
      <header className="app-header studio-appbar">
        <Button
          variant="ghost"
          className="tools-menu-button"
          size="icon"
          aria-label="Open tools navigation"
          onClick={() => setMobile(true)}
        >
          <Menu size={20} />
        </Button>
        <Link
          className="brand mobile-app-brand"
          to="/projects"
          aria-label="CPG Studio projects"
        >
          <CpgBrand />
        </Link>
        <div className="appbar-context">
          {onList ? null : location.pathname !==
            "/chat" ? (
            <label className="workspace-switch">
              <FolderOpen size={16} />
              <Select
                aria-label="Current design"
                className="workspace-select"
                value={project?.id ?? ""}
                disabled={busy || !projects.length}
                placeholder="Choose a design"
                onValueChange={(id) =>
                  void select(id).catch((e) => setError(e.message))
                }
                options={projects.map((p) => ({ value: p.id, label: p.name }))}
              />
            </label>
          ) : (
            <span className="appbar-tool">Private conversations</span>
          )}
          <span className="appbar-tool">
            {tool}
            {toolVersion(tool) && (
              <span className="tool-version" title={`${tool} version`}>
                v{toolVersion(tool)}
              </span>
            )}
          </span>
        </div>
        <div className="header-actions">
          <ThemeSwitch />
          {/* Data & Operation Analysis shows this button next to its own actions. */}
          {showProjectActions &&
            !location.pathname.endsWith("/data-analysis") && (
              <ZohoProjectButton project={project} />
            )}
          {showProjectActions && (
            <Button
              variant="outline"
              className="appbar-share"
              onClick={() => setSharing(true)}
            >
              <Users size={15} />
              <span>Share</span>
            </Button>
          )}
          <Popover.Root open={accountOpen} onOpenChange={setAccountOpen}>
            <Popover.Trigger asChild>
              <button className="account-trigger" aria-label="Account menu">
                <span className="person-avatar">{user!.name.charAt(0)}</span>
                <ChevronDown size={14} />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                className="account-menu"
                sideOffset={12}
                align="end"
              >
                <div className="account-menu-identity">
                  <strong>{user!.name}</strong>
                  <span>{user!.email}</span>
                </div>
                <Link to="/profile">
                  <UserRound size={16} />
                  My profile
                </Link>
                <Link to="/workspaces">
                  <FolderOpen size={16} />
                  All designs
                </Link>
                <button
                  disabled={signingOut}
                  onClick={() => {
                    setAccountOpen(false);
                    setLogoutError("");
                    setConfirmSignOut(true);
                  }}
                >
                  <LogOut size={16} />
                  {signingOut ? "Signing out..." : "Sign out"}
                </button>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </header>
      <ToolsSidebar
        collapsed={collapsed}
        mobileOpen={mobile}
        onToggle={() => setCollapsed((v) => !v)}
        onMobileOpenChange={setMobile}
        admin={user?.role === "admin"}
      />
      <main>
        {saveStatus !== "All changes saved" && (
          <div className="mobile-save-status" role="status">
            {saveStatus}
          </div>
        )}
        {(error || projectError) && (
          <div className="message error" role="alert">
            <span>{error || projectError}</span>
            <Button
              variant="ghost"
              onClick={() =>
                void flush()
                  .then(() => setError(""))
                  .catch((e) => setError(e.message))
              }
            >
              Retry save
            </Button>
            <Button
              variant="ghost"
              onClick={() => setConfirmReload(true)}
            >
              Reload design
            </Button>
          </div>
        )}
        <div
          style={{ display: "contents" }}
          inert={Boolean(
            project &&
            location.pathname.match(
              /^\/workspaces\/([^/]+)\/(configurator|system-configurator|pallet-calculator|data-analysis)$/,
            ) &&
            (busy || project.id !== location.pathname.split("/")[2]),
          )}
          aria-busy={busy}
        >
          {project ||
          !location.pathname.match(
            /^\/workspaces\/([^/]+)\/(configurator|system-configurator|pallet-calculator|data-analysis)$/,
          ) ? (
            <Outlet />
          ) : (
            <WorkspaceLoader />
          )}
        </div>
      </main>
      {(busy || navigation.state !== "idle") && (
        <div className="operation-status" role="status">
          Loading...
        </div>
      )}
      <WorkspaceShare open={sharing} onOpenChange={setSharing} />
      <ConfirmDialog
        open={confirmReload}
        onOpenChange={setConfirmReload}
        title="Reload this design?"
        description="Unsaved changes will be discarded."
        confirmLabel="Reload design"
        destructive
        onConfirm={() => window.location.reload()}
      />
      <ConfirmDialog
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        title="Sign out of CPG Studio?"
        description="Your pending changes will be saved before you sign out."
        confirmLabel="Sign out"
        onConfirm={() => void logout()}
        busy={signingOut}
        error={logoutError}
      />
    </div>
  );
}
