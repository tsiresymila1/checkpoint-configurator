import PasswordGenerator from "@/components/password-generator";
import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { Plus } from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useAuth, type User } from "@/features/auth/auth-provider";
export default function UsersPage() {
  const { user } = useAuth(),
    [users, setUsers] = useState<User[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [open, setOpen] = useState(false),
    [editing, setEditing] = useState<User | null>(null);
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [role, setRole] = useState("member"),
    [active, setActive] = useState(true),
    [formError, setFormError] = useState("");
  async function load() {
    setLoading(true);
    setError("");
    try {
      setUsers(await api<User[]>("/users"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (user?.role === "admin") void load();
  }, [user?.role]);
  if (user?.role !== "admin") return <Navigate to="/configurator" replace />;
  function edit(value: User | null) {
    setEditing(value);
    setName(value?.name ?? "");
    setEmail(value?.email ?? "");
    setRole(value?.role ?? "member");
    setActive(value?.is_active ?? true);
    setPassword("");
    setFormError("");
    setOpen(true);
  }
  return (
    <div className="main-content">
      <div className="page-heading">
        <div>
          <h1>Users</h1>
          <p>Manage accounts and workspace access.</p>
        </div>
        <Button onClick={() => edit(null)}>
          <Plus size={16} /> Add user
        </Button>
      </div>
      {error && (
        <div className="message error" role="alert">
          {error}
          <Button variant="ghost" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}
      {loading ? (
        <p role="status">Loading users…</p>
      ) : (
        <div className="users-table">
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.name}</strong>
                    <span>{u.email}</span>
                  </td>
                  <td>{u.role === "admin" ? "Administrator" : "Member"}</td>
                  <td>{u.is_active ? "Active" : "Inactive"}</td>
                  <td>
                    <Button variant="outline" onClick={() => edit(u)}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!busy) setOpen(value);
        }}
      >
        <DialogContent className="user-dialog">
          <DialogTitle>{editing ? "Edit user" : "Add user"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Update access or set a new password."
              : "The user can sign in with the password you set."}
          </DialogDescription>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setFormError("");
              try {
                await api(
                  editing ? "/users/" + editing.id : "/users",
                  json(
                    editing
                      ? {
                          name: name.trim(),
                          role,
                          is_active: active,
                          ...(password ? { new_password: password } : {}),
                        }
                      : { name: name.trim(), email, password, role },
                    editing ? "PATCH" : "POST",
                  ),
                );
                setOpen(false);
                await load();
              } catch (e) {
                setFormError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Name
              <Input
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Email
              <Input
                required
                type="email"
                disabled={!!editing}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              {editing ? "New password (optional)" : "Initial password"}
              <Input
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required={!editing}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <PasswordGenerator
              value={password}
              onGenerate={setPassword}
              disabled={busy}
            />
            <label>
              Role
              <select
                value={role}
                disabled={editing?.id === user.id}
                onChange={(e) => setRole(e.target.value)}
              >
                <option value="member">Member</option>
                <option value="admin">Administrator</option>
              </select>
            </label>
            {editing && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={active}
                  disabled={editing.id === user.id}
                  onChange={(e) => setActive(e.target.checked)}
                />{" "}
                Account active
              </label>
            )}
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <Button disabled={busy}>{busy ? "Saving…" : "Save user"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
