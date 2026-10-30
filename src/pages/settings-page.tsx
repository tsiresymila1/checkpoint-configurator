import PasswordGenerator from "@/components/password-generator";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { api, json } from "@/api";
export default function SettingsPage() {
  const { user } = useAuth(),
    [current, setCurrent] = useState(""),
    [password, setPassword] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="main-content account-page">
      <h1>Account settings</h1>
      <p>
        {user?.name} · {user?.email}
      </p>
      <h2>Change password</h2>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setMessage("");
          try {
            await api(
              "/auth/password",
              json({ current_password: current, new_password: password }),
            );
            setCurrent("");
            setPassword("");
            setMessage(
              "Password changed. Other sessions have been signed out.",
            );
          } catch (error) {
            setMessage((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Current password
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </label>
        <label>
          New password
          <Input
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <PasswordGenerator
          value={password}
          onGenerate={setPassword}
          disabled={busy}
        />
        <Button disabled={busy}>Change password</Button>
        <p role="status">{message}</p>
      </form>
    </div>
  );
}
