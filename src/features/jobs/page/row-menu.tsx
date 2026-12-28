import { MoreHorizontal } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/button";

type Action = { label: string; onSelect: () => void };
type Props = { label: string; disabled?: boolean; actions: (Action | false)[] };

/** The less common actions of a line, behind three dots. */
export default function RowMenu({ label, disabled, actions }: Props) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} disabled={disabled}>
          <MoreHorizontal />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" className="z-50 min-w-36 rounded-md border border-border bg-background p-1 shadow-md">
          {actions.map(
            (action) =>
              action && (
                <DropdownMenu.Item
                  key={action.label}
                  onSelect={action.onSelect}
                  className="cursor-pointer rounded-sm px-3 py-2 text-sm outline-none data-[highlighted]:bg-accent"
                >
                  {action.label}
                </DropdownMenu.Item>
              ),
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
