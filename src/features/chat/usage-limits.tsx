import { useCallback, useEffect, useState } from "react";
import "./usage-limits.css";
import { Gauge, RefreshCw } from "lucide-react";
import { Popover } from "radix-ui";
import { Button } from "@/components/ui/button";
import { api } from "@/api";

export type UsageWindow = {
  id: string;
  kind: "session" | "weekly" | "monthly";
  label: string;
  used_percent: number;
  resets_at: string | null;
  window_minutes: number | null;
};
export type Usage = {
  available: boolean;
  reason: string;
  message?: string;
  plan: string | null;
  windows: UsageWindow[];
  checked_at: string | null;
  stale: boolean;
};

/** "2h 14m", "3d 4h": how long until a window starts again. */
export function resetsIn(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const minutes = Math.round((Date.parse(iso) - now) / 60000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes <= 0) return "now";
  const days = Math.floor(minutes / 1440),
    hours = Math.floor((minutes % 1440) / 60),
    rest = minutes % 60;
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${rest}m`;
  return `${rest}m`;
}

export const level = (percent: number) =>
  percent >= 90 ? "high" : percent >= 70 ? "mid" : "ok";

const REASONS: Record<string, string> = {
  unsupported:
    "This login has no plan limits to show (for example an API key).",
  none: "The provider reported no limits for this login.",
  busy: "A response is running; the numbers will appear when it ends.",
  error: "The limits could not be read.",
};

function useUsage(connectionId: string) {
  const [usage, setUsage] = useState<Usage | null>(null),
    [loading, setLoading] = useState(false);
  const load = useCallback(
    async (refresh: boolean) => {
      setLoading(true);
      try {
        setUsage(
          await api<Usage>(
            `/chat/providers/${connectionId}/usage${refresh ? "?refresh=true" : ""}`,
          ),
        );
      } catch {
        setUsage(null);
      } finally {
        setLoading(false);
      }
    },
    [connectionId],
  );
  useEffect(() => {
    setUsage(null);
    void load(false);
    // The numbers move slowly and the server keeps them for a minute.
    const timer = setInterval(() => void load(false), 120000);
    return () => clearInterval(timer);
  }, [load]);
  return { usage, loading, load };
}

function Panel({
  usage,
  loading,
  reload,
  bare,
}: {
  usage: Usage | null;
  loading: boolean;
  reload: () => void;
  bare?: boolean;
}) {
  return (
    <section
      className="usage-panel"
      data-bare={bare}
      aria-label="Plan usage limits"
    >
      <header>
        <span>
          Usage limits
          {usage?.plan && <small>{usage.plan} plan</small>}
        </span>
        <button
          type="button"
          aria-label="Refresh usage limits"
          disabled={loading}
          onClick={reload}
        >
          <RefreshCw size={13} className={loading ? "usage-spin" : ""} />
        </button>
      </header>
      {usage?.available ? (
        <ul>
          {usage.windows.map((w) => (
            <li key={w.id} data-level={level(w.used_percent)}>
              <span>
                {w.label}
                <small>
                  {w.resets_at ? `resets in ${resetsIn(w.resets_at)}` : ""}
                </small>
              </span>
              <i
                role="progressbar"
                aria-label={w.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(w.used_percent)}
              >
                <b style={{ width: `${w.used_percent}%` }} />
              </i>
              <em>{Math.round(w.used_percent)}%</em>
            </li>
          ))}
        </ul>
      ) : (
        <p className="usage-note">
          {usage
            ? (usage.message ?? REASONS[usage.reason] ?? REASONS.error)
            : loading
              ? "Reading the limits..."
              : REASONS.error}
        </p>
      )}
      {usage?.stale && (
        <p className="usage-note">Last known numbers: a response is running.</p>
      )}
    </section>
  );
}

/** The 5-hour, weekly and monthly limits of a CLI connection, read from the CLI itself.
 * "panel" shows them in place (Connections); "menu" is an icon button that opens them in a popup. */
export function UsageLimits({
  connectionId,
  variant,
}: {
  connectionId: string;
  variant: "panel" | "menu";
}) {
  const { usage, loading, load } = useUsage(connectionId);
  if (variant === "panel")
    return (
      <Panel usage={usage} loading={loading} reload={() => void load(true)} />
    );
  // Nothing to show for a login without plan limits (an API key): no icon.
  if (!usage?.available) return null;
  const top = Math.max(...usage.windows.map((w) => w.used_percent));
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="usage-trigger"
          data-level={level(top)}
          aria-label={`Plan usage, ${Math.round(top)}% of the most used limit`}
          title="Plan usage"
        >
          <Gauge size={19} />
          <span className="usage-dot" aria-hidden="true" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="usage-pop"
          side="top"
          align="end"
          sideOffset={10}
        >
          <Panel
            bare
            usage={usage}
            loading={loading}
            reload={() => void load(true)}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
