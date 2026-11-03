import { useEffect, useRef, useState } from "react";
import { ExternalLink, Link2, X } from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Flow = {
  id: string;
  status: string;
  message: string;
  authorization_url?: string | null;
};
const active = (status: string) =>
  ["starting", "authorizing", "exchanging"].includes(status);

export default function OAuthConnect({
  connectionId,
  connected,
  disabled,
  onConnected,
}: {
  connectionId: string;
  connected: boolean;
  disabled: boolean;
  onConnected: () => void;
}) {
  const [flow, setFlow] = useState<Flow | null>(null),
    [error, setError] = useState(""),
    [starting, setStarting] = useState(false);
  const [clientId, setClientId] = useState(""),
    [clientSecret, setClientSecret] = useState(""),
    [scope, setScope] = useState("");
  const popup = useRef<Window | null>(null),
    pending = useRef<string | null>(null),
    openedUrl = useRef("");
  const onDone = useRef(onConnected);
  onDone.current = onConnected;
  const busy = starting || (!!flow && active(flow.status));
  useEffect(
    () => () => {
      if (pending.current)
        void api(
          `/chat/mcp-oauth/flows/${pending.current}/cancel`,
          json({}),
        ).catch(() => {});
      popup.current?.close();
    },
    [],
  );

  useEffect(() => {
    if (!flow?.id || !active(flow.status)) return;
    let stopped = false,
      timer: ReturnType<typeof setTimeout>;
    const id = flow.id;
    async function poll() {
      try {
        const value = await api<Flow>(`/chat/mcp-oauth/flows/${id}`);
        if (stopped) return;
        setFlow(value);
        if (value.status === "connected") {
          pending.current = null;
          popup.current?.close();
          onDone.current();
          return;
        }
        if (!active(value.status)) {
          pending.current = null;
          popup.current?.close();
          return;
        }
        if (
          value.authorization_url &&
          openedUrl.current !== value.authorization_url
        ) {
          openedUrl.current = value.authorization_url;
          if (popup.current && !popup.current.closed)
            popup.current.location.href = value.authorization_url;
        }
        if (popup.current?.closed && value.status === "authorizing") {
          await api(`/chat/mcp-oauth/flows/${id}/cancel`, json({}));
          pending.current = null;
          setFlow({
            ...value,
            status: "cancelled",
            message: "Authorization window closed. You can connect again.",
          });
          return;
        }
        timer = setTimeout(poll, 1500);
      } catch (e) {
        if (stopped) return;
        setError((e as Error).message);
        setFlow((v) => (v ? { ...v, status: "error" } : v));
        pending.current = null;
        popup.current?.close();
        void api(`/chat/mcp-oauth/flows/${id}/cancel`, json({})).catch(
          () => {},
        );
      }
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [flow?.id, flow?.status]);

  async function connect() {
    setError("");
    setStarting(true);
    openedUrl.current = "";
    popup.current = window.open("", "_blank", "popup,width=620,height=760");
    if (popup.current) {
      popup.current.document.title = "Connect MCP";
      popup.current.document.body.textContent =
        "Preparing secure sign-in. Please wait...";
      popup.current.opener = null;
    }
    try {
      const value = await api<Flow>(
        `/chat/mcp-connections/${connectionId}/oauth`,
        json({
          client_id: clientId.trim(),
          client_secret: clientSecret,
          scope: scope.trim(),
        }),
      );
      setClientSecret("");
      pending.current = active(value.status) ? value.id : null;
      setFlow(value);
    } catch (e) {
      setError((e as Error).message);
      popup.current?.close();
    } finally {
      setStarting(false);
    }
  }
  async function cancel() {
    if (!flow) return;
    try {
      await api(`/chat/mcp-oauth/flows/${flow.id}/cancel`, json({}));
      pending.current = null;
      popup.current?.close();
      setFlow({
        ...flow,
        status: "cancelled",
        message: "Authorization cancelled.",
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section className="mcp-oauth" aria-label="OAuth authorization">
      <h4>OAuth sign-in</h4>
      <p>
        Connect on the service's own sign-in page and review its permissions.
        Your existing connection stays available until the new authorization
        succeeds.
      </p>
      {disabled && (
        <p>Save your changes and enable this MCP before connecting.</p>
      )}
      <details>
        <summary>
          Registered OAuth client (only if required by the service)
        </summary>
        <p>
          Most compatible MCPs register CPG Studio automatically. If this
          service requires a pre-registered client, enter its details here.
          Redirect URL:{" "}
          <code>{window.location.origin}/api/chat/mcp-oauth/callback</code>
        </p>
        <label>
          OAuth client ID
          <Input
            value={clientId}
            disabled={busy}
            onChange={(e) => setClientId(e.target.value)}
            autoComplete="off"
          />
        </label>
        <label>
          OAuth client secret (optional)
          <Input
            type="password"
            value={clientSecret}
            disabled={busy}
            onChange={(e) => setClientSecret(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        <label>
          Scopes (optional, separated by spaces)
          <Input
            value={scope}
            disabled={busy}
            onChange={(e) => setScope(e.target.value)}
          />
        </label>
      </details>
      <div className="mcp-oauth-actions">
        <Button
          type="button"
          variant="outline"
          disabled={disabled || busy}
          onClick={() => void connect()}
        >
          <Link2 size={15} />
          {busy
            ? "Connecting..."
            : connected
              ? "Reconnect with OAuth"
              : "Connect with OAuth"}
        </Button>
        {busy && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => void cancel()}
            disabled={starting || !flow || !active(flow.status)}
          >
            <X size={15} />
            Cancel
          </Button>
        )}
      </div>
      {flow?.authorization_url && flow.status === "authorizing" && (
        <a
          href={flow.authorization_url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink size={14} /> Open authorization page
        </a>
      )}
      {flow && (
        <p role="status">
          {flow.message ||
            (flow.status === "starting"
              ? "Discovering the service's authorization settings..."
              : flow.status === "authorizing"
                ? "Complete sign-in in the authorization window."
                : "Verifying the authorization...")}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
