import { useEffect, useState } from "react";
import { Plus, Save } from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import "./mcp-settings.css";
import OAuthConnect from "./oauth-connect";
type Connection = {
  id: string;
  label: string;
  url: string;
  transport: "http" | "sse";
  enabled: boolean;
  has_token: boolean;
  auth_managed: boolean;
  oauth_connected?: boolean;
  built_in: boolean;
};
const blank = {
  id: "",
  label: "",
  url: "",
  transport: "http",
  enabled: true,
  token: "",
  clear_token: false,
};
export default function McpSettings({ onSaved }: { onSaved: () => void }) {
  const [connections, setConnections] = useState<Connection[]>([]),
    [selected, setSelected] = useState<string | null>(null),
    [form, setForm] = useState(blank),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  async function load() {
    setConnections(await api<Connection[]>("/chat/mcp-connections"));
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, []);
  function edit(c: Connection | null) {
    setSelected(c?.id ?? null);
    setForm(c ? { ...blank, ...c, token: "", clear_token: false } : blank);
    setError("");
    setSaved(false);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      if (!selected && connections.some((c) => c.id === form.id))
        throw new Error(
          "This ID already exists. Select it to edit, or use another ID.",
        );
      await api(
        `/chat/mcp-connections/${encodeURIComponent(form.id)}`,
        json(
          {
            label: form.label,
            url: form.url,
            transport: form.transport,
            enabled: form.enabled,
            token: form.token,
            clear_token: form.clear_token,
          },
          "PUT",
        ),
      );
      await load();
      setSelected(form.id);
      setForm((v) => ({ ...v, token: "", clear_token: false }));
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
    <section className="mcp-settings" aria-label="Manage MCP connections">
      <header>
        <h3>MCP servers</h3>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => edit(null)}
        >
          <Plus size={14} />
          Add MCP
        </Button>
      </header>
      <p>
        Shared with accounts that have Chat access. Zoho is included by default.
        New servers appear without restarting the application.
      </p>
      <div className="mcp-connection-list">
        {connections.map((c) => (
          <Button
            key={c.id}
            variant="outline"
            aria-pressed={selected === c.id}
            disabled={busy}
            onClick={() => edit(c)}
          >
            {c.label}
            {c.id === "zoho" ? " - Default" : ""}
            {!c.enabled ? " - Disabled" : ""}
          </Button>
        ))}
      </div>
      <form onSubmit={save}>
        <div className="mcp-fields">
          <label>
            Connection ID
            <Input
              required
              pattern="[a-z][a-z0-9_]{0,30}"
              maxLength={31}
              disabled={!!selected || busy}
              value={form.id}
              onChange={(e) => setForm({ ...form, id: e.target.value })}
              placeholder="analytics"
            />
          </label>
          <label>
            Name
            <Input
              required
              maxLength={80}
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              placeholder="Analytics"
            />
          </label>
        </div>
        <label>
          MCP URL (HTTPS)
          <Input
            required
            type="url"
            value={form.url}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
            placeholder="https://example.com/mcp"
          />
        </label>
        <label>
          Transport
          <Select
            aria-label="MCP transport"
            value={form.transport}
            onValueChange={(transport) => setForm({ ...form, transport })}
            options={[
              { value: "http", label: "Streamable HTTP" },
              { value: "sse", label: "SSE (legacy)" },
            ]}
          />
        </label>
        <label>
          Bearer token (optional)
          <Input
            type="password"
            autoComplete="new-password"
            value={form.token}
            onChange={(e) => setForm({ ...form, token: e.target.value })}
            placeholder={
              current?.has_token
                ? "Saved token - leave blank to keep"
                : "Public server or bearer token"
            }
          />
        </label>
        {current?.auth_managed && (
          <p>
            OAuth credentials are kept on the server and preserved while the URL
            is unchanged.
          </p>
        )}
        {(current?.has_token || current?.auth_managed) && (
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.clear_token}
              onChange={(e) =>
                setForm({ ...form, clear_token: e.target.checked })
              }
            />
            Clear saved authentication
          </label>
        )}
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
          />
          Connection enabled
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {saved && <p role="status">Connection saved.</p>}
        <Button disabled={busy}>
          <Save size={14} />
          {busy ? "Saving..." : "Save connection"}
        </Button>
      </form>
      {selected && current && (
        <OAuthConnect
          key={selected}
          connectionId={selected}
          connected={!!current.auth_managed || !!current.oauth_connected}
          disabled={
            busy ||
            !form.enabled ||
            form.url !== current.url ||
            form.transport !== current.transport ||
            !!form.token ||
            form.clear_token
          }
          onConnected={() => {
            void load().catch((e) => setError(e.message));
            onSaved();
          }}
        />
      )}
    </section>
  );
}
