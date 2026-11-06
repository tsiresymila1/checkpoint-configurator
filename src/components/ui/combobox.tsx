import { Popover } from "radix-ui";
import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  onValueChange: (value: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  id?: string;
  /** Shown under the list, e.g. a "Load more" button. */
  footer?: ReactNode;
  /** Search on the server: the options already match the typed text, so they are not filtered again.
   * Called after a short pause in typing, and with "" when the list opens. */
  onSearch?: (query: string) => void;
  /** A server search is running. */
  searching?: boolean;
  "aria-label": string;
};

/** A select whose list has its own search field, for long lists. */
export function Combobox({
  value,
  onValueChange,
  options,
  disabled,
  placeholder = "Select an option",
  searchPlaceholder = "Search...",
  emptyText = "No results",
  className,
  id,
  footer,
  onSearch,
  searching,
  "aria-label": label,
}: Props) {
  const listId = useId();
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null),
    list = useRef<HTMLDivElement>(null);
  // The label of the chosen option must survive a server search that no longer lists it.
  const chosen = useRef<{ value: string; label: string } | undefined>(undefined);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (onSearch) return options;
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);
  const selected =
    options.find((o) => o.value === value) ??
    (chosen.current?.value === value ? chosen.current : undefined);
  useEffect(() => {
    if (!open) return;
    setQuery("");
    const index = options.findIndex((o) => o.value === value);
    setActive(Math.max(0, index));
  }, [open]);
  useEffect(() => setActive(0), [query]);
  const search = useRef(onSearch);
  search.current = onSearch;
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => search.current?.(query.trim()), query ? 350 : 0);
    return () => clearTimeout(timer);
  }, [query, open]);
  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>('[data-active="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [active, open, filtered.length]);
  function choose(option?: { value: string }) {
    if (!option) return;
    chosen.current = options.find((o) => o.value === option.value);
    onValueChange(option.value);
    setOpen(false);
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          id={id}
          aria-label={label}
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
          className={cn("ui-select-trigger", className)}
        >
          <span>{selected?.label ?? placeholder}</span>
          <span>
            <ChevronDown size={14} />
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="ui-select-content ui-combobox-content"
          style={{ width: "var(--radix-popover-trigger-width)" }}
          sideOffset={5}
          collisionPadding={12}
          align="start"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            input.current?.focus();
          }}
        >
          <div className="ui-combobox-search">
            <Search size={14} aria-hidden="true" />
            <input
              ref={input}
              type="text"
              role="combobox"
              aria-label={label + " search"}
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={
                filtered[active] ? `${listId}-${active}` : undefined
              }
              autoComplete="off"
              spellCheck={false}
              placeholder={searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((v) => Math.min(filtered.length - 1, v + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((v) => Math.max(0, v - 1));
                } else if (e.key === "Home") {
                  e.preventDefault();
                  setActive(0);
                } else if (e.key === "End") {
                  e.preventDefault();
                  setActive(Math.max(0, filtered.length - 1));
                } else if (e.key === "Enter") {
                  // Never submit the surrounding form from the search field.
                  e.preventDefault();
                  choose(filtered[active]);
                }
              }}
            />
          </div>
          {/* A modal dialog locks page scrolling; keep wheel/touch scrolling inside this list. */}
          <div
            ref={list}
            id={listId}
            role="listbox"
            aria-label={label}
            className="ui-combobox-list"
            onWheel={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
          >
            {filtered.map((option, i) => (
              <div
                key={option.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={option.value === value}
                data-active={i === active}
                data-highlighted={i === active ? "" : undefined}
                data-state={option.value === value ? "checked" : "unchecked"}
                className="ui-select-option"
                onMouseMove={() => setActive(i)}
                onClick={() => choose(option)}
              >
                <span>{option.label}</span>
                {option.value === value && <Check size={14} />}
              </div>
            ))}
            {!filtered.length && (
              <p className="ui-combobox-empty" role="status">
                {searching ? "Searching..." : emptyText}
              </p>
            )}
          </div>
          {footer && <div className="ui-combobox-footer">{footer}</div>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
