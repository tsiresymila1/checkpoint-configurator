import type { ReactNode } from "react";
import { Info as InfoIcon } from "lucide-react";
import { Popover } from "radix-ui";

/** The small print of a screen, one click away: a quiet icon that opens it in a popup. */
export function Info({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="an-info"
          aria-label={label}
          title={label}
        >
          <InfoIcon aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="an-info-pop"
          side="bottom"
          align="start"
          sideOffset={6}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
