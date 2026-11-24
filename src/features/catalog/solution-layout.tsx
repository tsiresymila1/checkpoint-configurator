import { useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { SelectionButton, SelectionDialog, SelectionProvider } from "./selection";
import "./catalog.css";

/** The Solution Browser: the shop everybody browses, and the catalog the managers edit, as two tabs. */
export default function SolutionLayout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const manager = user?.role === "admin" || !!user?.tools.includes("catalog");
  const [picked, setPicked] = useState(false);
  const managing = pathname.startsWith("/solution-browser/manage");
  return (
    <SelectionProvider>
      <div className="main-content catalog">
        <header className="catalog-head">
          <div>
            <h1>Solution Browser</h1>
            <p>The products and services of CPG: compare them, then add what fits to a project.</p>
          </div>
          <SelectionButton onClick={() => setPicked(true)} />
        </header>
        <nav className="catalog-tabs" aria-label="Solution Browser">
          <Link to="/solution-browser" className={managing ? "" : "is-current"} aria-current={managing ? undefined : "page"}>
            Browse
          </Link>
          {manager && (
            <Link to="/solution-browser/manage" className={managing ? "is-current" : ""} aria-current={managing ? "page" : undefined}>
              Catalog
            </Link>
          )}
        </nav>
        <Outlet context={{ manager }} />
        <SelectionDialog open={picked} onOpenChange={setPicked} />
      </div>
    </SelectionProvider>
  );
}
