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
import { LogOut, Menu, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import ToolsSidebar from "@/components/tools-sidebar";
import { useAuth } from "@/features/auth/auth-provider";
import {
  ProjectProvider,
  useProject,
} from "@/features/projects/project-provider";
export function ProtectedLayout() {
  const auth = useAuth(),
    location = useLocation();
  if (auth.loading)
    return (
      <div className="status-page" role="status">
        Opening workspace…
      </div>
    );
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
    [error, setError] = useState("");
  const { user, signOut } = useAuth(),
    { busy, error: projectError, load, create } = useProject(),
    navigate = useNavigate(),
    navigation = useNavigation();
  useEffect(
    () =>
      localStorage.setItem("checkpoint.sidebar.collapsed", String(collapsed)),
    [collapsed],
  );
  return (
    <div
      className={`app-shell tools-layout ${collapsed ? "sidebar-collapsed" : ""}`}
    >
      <header className="app-header">
        <Button
          variant="ghost"
          className="tools-menu-button"
          size="icon"
          aria-label="Open tools navigation"
          onClick={() => setMobile(true)}
        >
          <Menu size={20} />
        </Button>
        <Link className="brand" to="/configurator">
          <CpgBrand inverse />
        </Link>
        <div className="header-actions">
          <Button
            variant="ghost"
            className="header-new"
            disabled={busy}
            onClick={() => void create().then(() => navigate("/configurator"))}
          >
            <Plus size={16} />
            <span>New project</span>
          </Button>
          <Link className="account-link" to="/settings">
            {user?.name}
          </Link>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Sign out"
            title="Sign out"
            onClick={() =>
              void signOut().catch((e) => setError((e as Error).message))
            }
          >
            <LogOut size={17} />
          </Button>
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
        {(error || projectError) && (
          <div className="message error" role="alert">
            <span>{error || projectError}</span>
            <Button
              variant="ghost"
              onClick={() => {
                setError("");
                void load();
              }}
            >
              Retry
            </Button>
          </div>
        )}
        <Outlet />
      </main>
      {(busy || navigation.state !== "idle") && (
        <div className="operation-status" role="status">
          Loading…
        </div>
      )}
    </div>
  );
}
