import { Navigate } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";

/** The same page as the Zoho Books web tab (public/ceo-dashboard.html); the server checks the right again on each report. */
export default function CeoDashboardPage() {
  const { user } = useAuth();
  if (!user?.tools.includes("finance")) return <Navigate to="/workspaces" replace />;
  return <iframe className="ceo-dashboard" src="/ceo-dashboard.html" title="CEO dashboard" />;
}
