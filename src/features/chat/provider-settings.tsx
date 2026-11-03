import { useEffect, useState } from "react";
import "./provider-settings.css";
import { Plus, Save, Server, KeyRound } from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import type { User } from "@/features/auth/auth-provider";

type Connection = {
  id: string;
  name: string;
  kind: string;
  base_url: string;
  models: string[];
  default_model: string;
  is_default: boolean;
  enabled: boolean;
  shared: boolean;
  allowed_users: string[];
  has_key: boolean;
};
const blank = {
  name: "",
  kind: "openai_chat",
  base_url: "https://api.openai.com/v1",
  models: "",
  default_model: "",
  is_default: false,
  enabled: true,
  shared: false,
  allowed_users: [] as string[],
  api_key: "",
  clear_key: false,
};
export default function ProviderSettings({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  onSaved: () => void;
}) {
  const [connections, setConnections] = useState<Connection[]>([]),
    [users, setUsers] = useState<User[]>([]),
    [selected, setSelected] = useState<string | null>(null),
    [form, setForm] = useState(blank),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  useEffect(() => {
    if (open) {
      setError("");
      setSaved(false);
      void Promise.all([
        api<Connection[]>("/chat/providers"),
        api<User[]>("/users"),
      ])
        .then(([values, accounts]) => {
          setConnections(values);
          setUsers(accounts);
        })
        .catch((e) => setError(e.message));
    } else {
      setForm(blank);
      setSelected(null);
    }
  }, [open]);
  function edit(value: Connection | null) {
    setSelected(value?.id || null);
    setForm(
      value
        ? {
            ...blank,
            ...value,
            models: value.models.join(", "),
            api_key: "",
            clear_key: false,
          }
        : blank,
    );
    setSaved(false);
    setError("");
  }
  async function save() {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const names = form.models
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
      const body = {
        name: form.name,
        kind: form.kind,
        base_url: form.base_url,
        api_key: form.api_key,
        clear_key: form.clear_key,
        models: names,
        default_model: form.default_model || names[0],
        is_default: form.is_default,
        enabled: form.enabled,
        shared: form.shared,
        allowed_users: form.allowed_users,
      };
      const result = await api<Connection>(
        `/chat/providers${selected ? "/" + selected : ""}`,
        json(body, selected ? "PUT" : "POST"),
      );
      const values = await api<Connection[]>("/chat/providers");
      setConnections(values);
      edit(result);
      setSaved(true);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const current = connections.find((c) => c.id === selected);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="chat-provider-modal">
        <DialogHeader>
          <DialogTitle>Model connections</DialogTitle>
          <DialogDescription>
            Configure an OpenAI-compatible or Anthropic endpoint and choose who
            can use it. Keys stay encrypted on the server.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="chat-provider-layout">
            <nav aria-label="Model connections">
              <Button variant="outline" onClick={() => edit(null)}>
                <Plus size={15} /> Add connection
              </Button>
              {connections.map((value) => (
                <button
                  className={selected === value.id ? "selected" : ""}
                  key={value.id}
                  onClick={() => edit(value)}
                >
                  <Server size={15} />
                  <span>
                    {value.name}
                    <small>
                      {value.enabled
                        ? value.shared
                          ? "All Chat users"
                          : "Restricted access"
                        : "Disabled"}
                    </small>
                  </span>
                </button>
              ))}
              <p className="chat-muted">
                The server's environment connection remains available when
                configured.
              </p>
            </nav>
            <form
              id="dialog-form-provider-settings-0"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <h3>{selected ? "Edit connection" : "New connection"}</h3>
              {error && (
                <p className="chat-inline-error" role="alert">
                  {error}
                </p>
              )}
              {saved && (
                <p className="chat-saved" role="status">
                  Connection saved. The key is never returned to the browser.
                </p>
              )}
              <label>
                Name
                <Input
                  value={form.name}
                  onChange={(e) =>
                    setForm((v) => ({ ...v, name: e.target.value }))
                  }
                  maxLength={80}
                  required
                  placeholder="My model gateway"
                />
              </label>
              <label>
                API protocol
                <Select
                  aria-label="API protocol"
                  value={form.kind}
                  onValueChange={(kind) =>
                    setForm((v) => ({
                      ...v,
                      kind,
                      base_url:
                        kind === "anthropic"
                          ? "https://api.anthropic.com"
                          : "https://api.openai.com/v1",
                    }))
                  }
                  options={[
                    {
                      value: "openai_chat",
                      label: "OpenAI-compatible · Chat Completions",
                    },
                    { value: "openai_responses", label: "OpenAI · Responses" },
                    { value: "anthropic", label: "Anthropic · Messages" },
                  ]}
                />
              </label>
              <label>
                API base URL
                <Input
                  value={form.base_url}
                  onChange={(e) =>
                    setForm((v) => ({ ...v, base_url: e.target.value }))
                  }
                  required
                  type="url"
                  placeholder="https://your-provider.example/v1"
                />
                <small>
                  Use the base URL, without an API key in the URL. HTTP is
                  supported for local gateways; use HTTPS for hosted endpoints.
                </small>
              </label>
              <label>
                <span>
                  <KeyRound size={14} /> API key{" "}
                  {current?.has_key && <small>Configured</small>}
                </span>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={form.api_key}
                  onChange={(e) =>
                    setForm((v) => ({ ...v, api_key: e.target.value }))
                  }
                  placeholder={
                    current?.has_key
                      ? "Leave empty to keep the current key"
                      : "API key (optional for a local compatible gateway)"
                  }
                />
              </label>
              {current?.has_key && (
                <label className="chat-check">
                  <input
                    type="checkbox"
                    checked={form.clear_key}
                    onChange={(e) =>
                      setForm((v) => ({ ...v, clear_key: e.target.checked }))
                    }
                  />{" "}
                  Remove the stored API key
                </label>
              )}
              <label>
                Model IDs
                <Input
                  value={form.models}
                  onChange={(e) =>
                    setForm((v) => ({ ...v, models: e.target.value }))
                  }
                  required
                  placeholder="model-one, model-two"
                />
                <small>
                  Comma-separated model IDs exactly as exposed by this endpoint.
                </small>
              </label>
              <label>
                Default model for this connection
                <Input
                  value={form.default_model}
                  onChange={(e) =>
                    setForm((v) => ({ ...v, default_model: e.target.value }))
                  }
                  placeholder="First model if left empty"
                />
              </label>
              <div className="chat-provider-flags">
                <label className="chat-check">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) =>
                      setForm((v) => ({ ...v, enabled: e.target.checked }))
                    }
                  />{" "}
                  Enable connection
                </label>
                <label className="chat-check">
                  <input
                    type="checkbox"
                    checked={form.is_default}
                    onChange={(e) =>
                      setForm((v) => ({ ...v, is_default: e.target.checked }))
                    }
                  />{" "}
                  Use as the default chat connection
                </label>
              </div>
              <fieldset>
                <legend>Access</legend>
                <p>
                  Administrators can use every enabled connection. Other
                  accounts must have Chat access and be allowed here.
                </p>
                <label className="chat-check">
                  <input
                    type="checkbox"
                    checked={form.shared}
                    onChange={(e) =>
                      setForm((v) => ({ ...v, shared: e.target.checked }))
                    }
                  />{" "}
                  Allow all accounts with Chat access
                </label>
                {!form.shared && (
                  <div className="chat-provider-users">
                    {users
                      .filter((u) => u.role !== "admin")
                      .map((account) => (
                        <label className="chat-check" key={account.id}>
                          <input
                            type="checkbox"
                            checked={form.allowed_users.includes(account.id)}
                            onChange={(e) =>
                              setForm((v) => ({
                                ...v,
                                allowed_users: e.target.checked
                                  ? [...v.allowed_users, account.id]
                                  : v.allowed_users.filter(
                                      (id) => id !== account.id,
                                    ),
                              }))
                            }
                          />
                          <span>
                            {account.name}
                            <small>
                              {account.email}
                              {!account.tools.includes("chat")
                                ? " · Chat access not assigned"
                                : ""}
                            </small>
                          </span>
                        </label>
                      ))}
                  </div>
                )}
              </fieldset>
            </form>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button
            form="dialog-form-provider-settings-0"
            disabled={busy || !form.name.trim() || !form.models.trim()}
            type="submit"
          >
            <Save size={15} />
            {busy ? "Saving…" : "Save connection"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
