import { Link, NavLink, Outlet, useLocation } from "react-router";
import WorkspaceLoader from "@/components/workspace-loader";
import ThemeSwitch from "@/components/theme-switch";
import { Button } from "@/components/ui/button";
import { isStaff, useAuth, type User } from "@/features/auth/auth-provider";
import "../lite.css";
import AccountMenu from "./account-menu";
import SignIn from "./sign-in";

/** Wizard Lite accounts, and the members of the team who have the configurators. */
export const canOpenLite = (user: User) => user.role === "lite_user" || user.role === "admin" || (isStaff(user) && user.tools.includes("configurator"));

export const Brand = () => (
  <span className="wl-brand"><img src="/brand/cpg-symbol-white.png" alt="" width={34} height={26} /><span>Warehouse Wizard <b>Lite</b></span></span>
);

/** Nothing of Lite is shown before the sign-in: it is not a public page. */
export default function LiteShell() {
  const { user, loading, error, refresh, signOut } = useAuth(),
    working = /^\/wizard-lite\/(p|received)\/./.test(useLocation().pathname);
  if (loading) return <WorkspaceLoader />;
  if (error) return <Notice title="Connection unavailable" text={error}><Button onClick={() => void refresh()}>Retry</Button></Notice>;
  if (!user) return <SignIn />;
  if (!canOpenLite(user))
    return (
      <Notice title="Wizard Lite is not open to this account" text="Ask your Checkpoint contact for an access.">
        <Button asChild variant="outline"><Link to="/">Go to my pages</Link></Button>
        <Button onClick={() => void signOut()}>Sign in with another account</Button>
      </Notice>
    );
  // A project takes the whole window, with its own bar.
  if (working) return <Outlet />;
  return (
    <div className="wl-app">
      <header className="wl-bar">
        <Link to="/wizard-lite" aria-label="Warehouse Wizard Lite, my projects"><Brand /></Link>
        <nav aria-label="Wizard Lite">
          <NavLink to="/wizard-lite" end>My projects</NavLink>
          {isStaff(user) && <NavLink to="/wizard-lite/received">Received</NavLink>}
          {user.role === "admin" && <NavLink to="/wizard-lite/prices">Prices</NavLink>}
        </nav>
        <div className="wl-bar-end"><ThemeSwitch /><AccountMenu /></div>
      </header>
      <main className="wl-page"><Outlet /></main>
    </div>
  );
}

function Notice({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return <div className="status-page" role="alert"><h1>{title}</h1><p>{text}</p><div className="flex flex-wrap gap-2">{children}</div></div>;
}
