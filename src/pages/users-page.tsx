import { Pagination, useTablePage } from "@/features/tables/pagination";
import SelectionCheckbox from "@/features/tables/selection-checkbox";
import BulkActions from "@/features/tables/bulk-actions";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { Plus } from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PeopleTabs from "@/features/users/people-tabs";
import UserForm from "@/features/users/user-form";
import { useAuth, type User } from "@/features/auth/auth-provider";
export default function UsersPage() {
  const { user } = useAuth(),
    [users, setUsers] = useState<User[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [open, setOpen] = useState(false),
    [editing, setEditing] = useState<User | null>(null);
  const [query, setQuery] = useState("");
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
  const [selected, setSelected] = useState<string[]>([]);
  const filtered = users.filter((u) =>
    (u.name + " " + u.email).toLowerCase().includes(query.toLowerCase()),
  );
  const pagination = useTablePage(filtered, query),
    { visible } = pagination;
  const eligible = visible.filter((u) => u.id !== user?.id);
  const chosen = users.filter(
    (u) => selected.includes(u.id) && u.id !== user?.id,
  );
  if (user?.role !== "admin") return <Navigate to="/configurator" replace />;
  function edit(value: User | null) {
    setEditing(value);
    setOpen(true);
  }
  return (
    <div className="workspace-page users-page">
      <div className="workspace-page-title">
        <div>
          <h1>Users</h1>
          <p>The Checkpoint team, its passwords and its tools.</p>
        </div>
        <Button onClick={() => edit(null)}>
          <Plus size={16} /> Add user
        </Button>
      </div>
      <PeopleTabs />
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
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected([]);
            }}
          />
        </div>
        <span>
          {users.length} user{users.length === 1 ? "" : "s"}
        </span>
      </div>
      <BulkActions
        count={chosen.length}
        names={chosen.map((u) => u.name)}
        busy={busy}
        onClear={() => setSelected([])}
        description="Accounts, sessions and private chats will be deleted. Owned projects will be transferred to you."
        onDelete={async () => {
          setBusy(true);
          try {
            await api(
              "/users/bulk-delete",
              json({ ids: chosen.map((u) => u.id) }),
            );
            await load();
          } finally {
            setBusy(false);
          }
        }}
      />
      <div className="workspace-list user-list selectable-list">
        <div className="workspace-list-head user-list-head">
          <SelectionCheckbox
            label="Select users on this page"
            checked={
              eligible.length > 0 &&
              eligible.every((u) => selected.includes(u.id))
            }
            partial={
              eligible.some((u) => selected.includes(u.id)) &&
              !eligible.every((u) => selected.includes(u.id))
            }
            disabled={busy}
            onChange={(v) =>
              setSelected((ids) =>
                v
                  ? [...new Set([...ids, ...eligible.map((u) => u.id)])]
                  : ids.filter((id) => !eligible.some((u) => u.id === id)),
              )
            }
          />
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
          visible.map((u) => (
            <div className="workspace-row user-list-row" key={u.id}>
              <SelectionCheckbox
                label={`Select ${u.name}`}
                checked={selected.includes(u.id)}
                disabled={busy || u.id === user?.id}
                onChange={(v) =>
                  setSelected((ids) =>
                    v ? [...ids, u.id] : ids.filter((id) => id !== u.id),
                  )
                }
              />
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
      <Pagination
        total={filtered.length}
        label="Users"
        busy={busy}
        {...pagination}
      />
      {open && (
        <UserForm
          editing={editing}
          onClose={() => setOpen(false)}
          onSaved={load}
        />
      )}
    </div>
  );
}
