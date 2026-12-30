import { Link, NavLink } from "react-router";
import { BookOpen, DollarSign, FolderOpen, FolderKanban, Inbox, UserRoundCheck } from "lucide-react";
import ThemeSwitch from "@/components/theme-switch";
import { isStaff, type User } from "@/features/auth/auth-provider";
import AccountMenu from "./account-menu";
import { Brand } from "./door";

/** Where one goes in Wizard Lite. An agent only has projects; the team also reads what was sent, and administrators set it up. */
export default function Sidebar({ user }: { user: User }) {
  const staff = isStaff(user), admin = user.role === "admin";
  return (
    <aside className="wl-side">
      <Link to="/wizard-lite" className="wl-side-home" aria-label="Warehouse Wizard Lite, my projects"><Brand /></Link>
      <nav aria-label="Wizard Lite">
        <NavLink to="/wizard-lite" end><FolderOpen size={18} /><span>My projects</span></NavLink>
        <NavLink to="/wizard-lite/guide"><BookOpen size={18} /><span>Guide</span></NavLink>
        {staff && <h2>Checkpoint team</h2>}
        {staff && <NavLink to="/wizard-lite/received"><Inbox size={18} /><span>Received</span></NavLink>}
        {admin && <NavLink to="/wizard-lite/prices"><DollarSign size={18} /><span>Prices</span></NavLink>}
        {admin && <NavLink to="/accounts"><UserRoundCheck size={18} /><span>Accounts</span></NavLink>}
        <NavLink to="/wizard-lite/account"><UserRoundCheck size={18} /><span>My account</span></NavLink>
        {!staff && user.role !== "lite_user" && <NavLink to="/my"><FolderKanban size={18} /><span>Client portal</span></NavLink>}
      </nav>
      <div className="wl-side-end"><AccountMenu named /><ThemeSwitch /></div>
    </aside>
  );
}
