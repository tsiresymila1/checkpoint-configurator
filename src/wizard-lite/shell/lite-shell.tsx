import { Link, Outlet, useLocation } from "react-router";
import WorkspaceLoader from "@/components/workspace-loader";
import { Button } from "@/components/ui/button";
import { isStaff, useAuth, type User } from "@/features/auth/auth-provider";
import "../lite.css";
import Sidebar from "./sidebar";
import SignIn from "./sign-in";

/** Wizard Lite accounts, and the members of the team who have the configurators. */
export const canOpenLite = (user: User) => user.lite_access || user.role === "lite_user" || user.role === "admin" || (isStaff(user) && user.tools.includes("configurator"));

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
    <div className="wl-app wl-home">
      <Sidebar user={user} />
      <main className="wl-page"><Outlet /></main>
    </div>
  );
}

function Notice({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return <div className="status-page" role="alert"><h1>{title}</h1><p>{text}</p><div className="flex flex-wrap gap-2">{children}</div></div>;
}
