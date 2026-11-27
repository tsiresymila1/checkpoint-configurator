import { useState } from "react";
import { Outlet, useLocation } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { SelectionButton, SelectionDialog, SelectionProvider } from "./selection";
import "./catalog.css";

/** The Solution Browser: its two pages (Browse, the shop everybody uses, and Catalog, which managers edit) are
 *  sub-menus of the tool in the sidebar. */
export default function SolutionLayout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const manager = user?.role === "admin" || !!user?.tools.includes("catalog");
  const [picked, setPicked] = useState(false);
  const managing = pathname.startsWith("/solution-browser/manage");
  const onProduct = pathname.startsWith("/solution-browser/p/");
  return (
    <SelectionProvider>
      <div className="main-content catalog">
        <div className="catalog-inner">
          <header className={`catalog-head ${onProduct ? "is-compact" : ""}`}>
            {!onProduct && (
              <div>
                <h1>{managing ? "Catalog" : "Solution Browser"}</h1>
                <p>
                  {managing
                    ? "Add, edit and publish the products and services shown in the Solution Browser."
                    : "The products and services of CPG: describe the operation, compare what suits it, then add what fits to a project."}
                </p>
              </div>
            )}
            <SelectionButton onClick={() => setPicked(true)} />
          </header>
          <Outlet context={{ manager }} />
          <SelectionDialog open={picked} onOpenChange={setPicked} />
        </div>
      </div>
    </SelectionProvider>
  );
}
