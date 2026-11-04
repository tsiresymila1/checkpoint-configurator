import { DropdownMenu } from "radix-ui";
import {
  MoreHorizontal,
  Pencil,
  Trash2,
  FolderOpen,
  Warehouse,
  Boxes,
  Users,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import SelectionCheckbox from "@/features/tables/selection-checkbox";
import type { Project } from "@/types";
export default function WorkspaceRow({
  p,
  userId,
  selected,
  busy,
  onSelect,
  onOpen,
  onRename,
  onDelete,
  onZoho,
}: {
  p: Project;
  userId: string;
  selected: boolean;
  busy: boolean;
  onSelect: (v: boolean) => void;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
  onZoho: () => void;
}) {
  return (
    <div className="workspace-row">
      <SelectionCheckbox
        label={`Select ${p.name}`}
        checked={selected}
        disabled={p.owner_id !== userId || busy}
        onChange={(v) => onSelect(v)}
      />
      <button
        className="workspace-open"
        disabled={busy}
        onClick={() => onOpen()}
        aria-label={`Open ${p.name}`}
      >
        <span className="workspace-name">
          <FolderOpen size={20} />
          <span>
            <strong>{p.name}</strong>
            <small>
              {p.owner_id === userId ? "Owner" : "Editor"}
              {p.zoho_link && " - Zoho linked"}
              <span className="workspace-mobile-access">
                {p.owner_id !== userId
                  ? " - Shared with you"
                  : p.members.length
                    ? ` - ${p.members.length + 1} members`
                    : " - Only you"}
              </span>
            </small>
          </span>
        </span>
        <span className="workspace-tools">
          {p.tool_settings.configurator && (
            <span>
              <Warehouse size={15} />
              Warehouse
            </span>
          )}
          {p.tool_settings.pallet && (
            <span>
              <Boxes size={15} />
              Pallet
            </span>
          )}
          {!Object.keys(p.tool_settings).length && (
            <span>No saved parameters</span>
          )}
        </span>
        <span className="workspace-access">
          <Users size={15} />
          {p.owner_id === userId
            ? p.members.length
              ? `${p.members.length + 1} members`
              : "Only you"
            : "Shared with you"}
        </span>
      </button>
      {p.owner_id === userId ? (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="workspace-actions-trigger"
              disabled={busy}
              aria-label={`Actions for ${p.name}`}
            >
              <MoreHorizontal size={17} />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className="row-menu"
              align="end"
              sideOffset={5}
            >
              <DropdownMenu.Item
                onSelect={() => {
                  onRename();
                }}
              >
                <Pencil size={15} />
                Rename
              </DropdownMenu.Item>
              {p.zoho_link && (
                <DropdownMenu.Item onSelect={onZoho}>
                  <ArrowUpRight size={15} />
                  Zoho project data
                </DropdownMenu.Item>
              )}
              <DropdownMenu.Item
                className="destructive"
                onSelect={() => {
                  onDelete();
                }}
              >
                <Trash2 size={15} />
                Delete project
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      ) : (
        <ArrowUpRight size={16} />
      )}
    </div>
  );
}
