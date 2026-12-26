import { useState } from "react";
import { Select } from "@/components/ui/select";
import PasswordGenerator from "@/components/password-generator";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import { useAuth, type User } from "@/features/auth/auth-provider";
export default function UserForm({
  editing,
  onClose,
  onSaved,
}: {
  editing: User | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(editing?.name ?? ""),
    [email, setEmail] = useState(editing?.email ?? ""),
    [password, setPassword] = useState(""),
    [role, setRole] = useState<string>(editing?.role ?? "member"),
    [active, setActive] = useState(editing?.is_active ?? true),
    [formError, setFormError] = useState("");
  const [tools, setTools] = useState<string[]>(
    editing?.tools ?? ["configurator", "pallet"],
  );
  return (
    <Dialog
      open={true}
      onOpenChange={(_value) => {
        if (!busy) onClose();
      }}
    >
      <DialogContent className="user-dialog">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit user" : "Add user"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Update access or set a new password."
              : "The user can sign in with the password you set."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <form
            id="dialog-form-user-form-0"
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
                await onSaved();
                onClose();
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
                disabled={editing?.id === user!.id}
                onValueChange={setRole}
                options={[
                  { value: "member", label: "Member" },
                  { value: "admin", label: "Administrator" },
                ]}
              />
            </label>
            <fieldset>
              <legend>Tool access</legend>
              {role === "admin" ? (
                <p>Administrators can access all tools. The CEO dashboard is given person by person.</p>
              ) : (
                [
                  ["configurator", "WH Wizard"],
                  ["pallet", "SKU Wizard"],
                  ["chat", "Chat · shared Zoho MCP connection"],
                  ["analysis", "Data & Operation Analysis · reads Client Data through the shared Zoho connection"],
                  ["catalog", "Solution Browser catalog · adds, edits and publishes the products (everybody can browse them)"],
                ].map(([id, label]) => (
                  <label className="checkbox-label" key={id}>
                    <input
                      type="checkbox"
                      checked={tools.includes(id)}
                      onChange={(e) =>
                        setTools((v) =>
                          e.target.checked
                            ? [...v, id]
                            : v.filter((t) => t !== id),
                        )
                      }
                    />
                    {label}
                  </label>
                ))
              )}
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={tools.includes("finance")}
                  onChange={(e) =>
                    setTools((v) =>
                      e.target.checked ? [...v, "finance"] : v.filter((t) => t !== "finance"),
                    )
                  }
                />
                CEO dashboard · the company's figures from Zoho Books
              </label>
            </fieldset>
            {editing && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={active}
                  disabled={editing.id === user!.id}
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
          </form>
        </DialogBody>
        <DialogFooter>
          <Button form="dialog-form-user-form-0" disabled={busy}>
            {busy ? "Saving…" : "Save user"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
