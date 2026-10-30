import PasswordGenerator from "@/components/password-generator";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { api, json } from "@/api";
export default function SettingsPage() {
  const { user, updateProfile } = useAuth(),
    [name, setName] = useState(user?.name ?? ""),
    [profileMessage, setProfileMessage] = useState(""),
    [profileBusy, setProfileBusy] = useState(false),
    [current, setCurrent] = useState(""),
    [password, setPassword] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="main-content account-page">
      <div className="workspace-page-title">
        <div>
          <h1>My profile</h1>
          <p>Your details and account security.</p>
        </div>
      </div>
      <section className="profile-section">
        <div className="profile-section-heading">
          <h2>Personal details</h2>
          <p>Your name is visible to people in shared workspaces.</p>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setProfileBusy(true);
            setProfileMessage("");
            try {
              await updateProfile(name);
              setProfileMessage("Profile updated.");
            } catch (e) {
              setProfileMessage((e as Error).message);
            } finally {
              setProfileBusy(false);
            }
          }}
        >
          <div className="profile-identity">
            <span className="person-avatar">{user?.name.charAt(0)}</span>
            <div>
              <strong>{user?.name}</strong>
              <small>
                {user?.role === "admin" ? "Administrator" : "Team member"}
              </small>
            </div>
          </div>
          <label>
            Full name
            <Input
              value={name}
              required
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Email address
            <Input value={user?.email ?? ""} disabled />
            <small>
              Contact your administrator to change your email address.
            </small>
          </label>
          <Button disabled={profileBusy || !name.trim()}>Save profile</Button>
          <p role="status">{profileMessage}</p>
        </form>
      </section>
      <section className="profile-section">
        <div className="profile-section-heading">
          <h2>Password</h2>
          <p>Use a unique password with at least 12 characters.</p>
        </div>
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
      </section>
    </div>
  );
}
