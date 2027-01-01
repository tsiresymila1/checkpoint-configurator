import { useState } from "react";
import { useAuth } from "@/features/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ThemeSwitch from "@/components/theme-switch";
import { KEEPING } from "../keeping";

export default function AccountPage() {
  const { user, updateProfile } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true); setMessage("");
    try { await updateProfile(name.trim()); setMessage("Profile saved."); }
    catch { setMessage("Profile could not be saved."); }
    finally { setBusy(false); }
  }
  return <div className="wl-account-page">
    <div className="wl-title"><div><h1>My account</h1><p>Manage your Warehouse Wizard Lite profile.</p></div></div>
    <form onSubmit={(e) => void save(e)}>
      <label>Name<Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} required /></label>
      <label>Email<Input value={user.email} readOnly /></label>
      <Button disabled={busy || !name.trim() || name.trim() === user.name} type="submit">Save profile</Button>
      {message && <p role="status">{message}</p>}
    </form>
    <div className="wl-account-appearance"><span>Appearance</span><ThemeSwitch /></div>
    <section className="wl-kept"><h2>What is kept, and for how long</h2><ul>{KEEPING.lines.map((x) => <li key={x}>{x}</li>)}</ul></section>
  </div>;
}