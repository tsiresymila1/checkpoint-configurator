import { Select } from "@/components/ui/select";
import { Search } from "lucide-react";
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
    [formError, setFormError] = useState(""),
    [query, setQuery] = useState("");
  const [tools,setTools] = useState<string[]>(["configurator","pallet"]);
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
    setTools(value?.tools ?? ["configurator","pallet"]);
    setName(value?.name ?? "");
    setEmail(value?.email ?? "");
    setRole(value?.role ?? "member");
    setActive(value?.is_active ?? true);
    setPassword("");
    setFormError("");
    setOpen(true);
  }
  return (
    <div className="workspace-page users-page">
      <div className="workspace-page-title">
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
      <div className="workspace-list-toolbar">
        <div className="workspace-search">
          <Search size={17} />
          <Input
            aria-label="Search users"
            placeholder="Search users..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <span>
          {users.length} user{users.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="workspace-list user-list">
        <div className="workspace-list-head user-list-head">
          <span>User</span>
          <span>Role</span>
          <span>Status</span>
          <span />
        </div>
        {loading ? (
          <p className="list-loading" role="status">
            Loading users...
          </p>
        ) : (
          users
            .filter((u) =>
              (u.name + " " + u.email)
                .toLowerCase()
                .includes(query.toLowerCase()),
            )
            .map((u) => (
              <div className="workspace-row user-list-row" key={u.id}>
                <span className="user-list-person">
                  <span className="person-avatar">{u.name.charAt(0)}</span>
                  <span>
                    <strong>{u.name}</strong>
                    <small>{u.email}</small>
                  </span>
                </span>
                <span className="user-list-role">
                  {u.role === "admin" ? "Administrator" : "Member"}
                </span>
                <span
                  className={`user-list-status ${u.is_active ? "" : "is-inactive"}`}
                >
                  {u.is_active ? "Active" : "Inactive"}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => edit(u)}
                  aria-label={`Edit ${u.name}`}
                >
                  Edit
                </Button>
              </div>
            ))
        )}
        {!loading &&
          !users.some((u) =>
            (u.name + " " + u.email)
              .toLowerCase()
              .includes(query.toLowerCase()),
          ) && (
            <div className="workspace-empty">
              <h2>No matching users</h2>
              <p>Try another name or email address.</p>
            </div>
          )}
      </div>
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
                          tools,
                          is_active: active,
                          ...(password ? { new_password: password } : {}),
                        }
                      : { name: name.trim(), email, password, role, tools },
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
              <Select
                aria-label="User role"
                value={role}
                disabled={editing?.id === user.id}
                onValueChange={setRole}
                options={[
                  { value: "member", label: "Member" },
                  { value: "admin", label: "Administrator" },
                ]}
              />
            </label>
            <fieldset><legend>Tool access</legend>{role === "admin" ? <p>Administrators can access all tools.</p> : [["configurator","Configurator"],["pallet","Pallet calculator"]].map(([id,label])=><label className="checkbox-label" key={id}><input type="checkbox" checked={tools.includes(id)} onChange={e=>setTools(v=>e.target.checked?[...v,id]:v.filter(t=>t!==id))}/>{label}</label>)}</fieldset>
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
