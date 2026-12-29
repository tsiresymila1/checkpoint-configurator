import { NavLink } from "react-router";
import { cn } from "@/lib/utils";

const TABS = [["/users", "Checkpoint team"], ["/accounts", "Clients, partners and Wizard Lite"]];

/** Everybody who can sign in, in two lists: they do not open the same things. */
export default function PeopleTabs() {
  return (
    <nav aria-label="Accounts" className="mb-5 flex flex-wrap gap-1 border-b border-border">
      {TABS.map(([to, label]) => (
        <NavLink key={to} to={to} className={({ isActive }) => cn("-mb-px border-b-2 px-3 py-2 text-sm font-medium", isActive ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
