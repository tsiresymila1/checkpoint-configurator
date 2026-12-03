import { useState } from "react";
import { Popover } from "radix-ui";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import "./date-picker.css";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const two = (n: number) => String(n).padStart(2, "0");
/** MM-DD-YYYY, the way dates are written on the company documents. */
export const formatDate = (d: Date) => `${two(d.getMonth() + 1)}-${two(d.getDate())}-${d.getFullYear()}`;
export function parseDate(value: string): Date | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value.trim());
  if (!m) return null;
  const d = new Date(+m[3], +m[1] - 1, +m[2]);
  return d.getMonth() === +m[1] - 1 && d.getDate() === +m[2] ? d : null;
}

/** A button that opens a calendar: month and year lists, the days, Today and Clear. The value is "MM-DD-YYYY". */
export function DatePicker({ value, onValueChange, "aria-label": label }: { value: string; onValueChange: (value: string) => void; "aria-label": string }) {
  const [open, setOpen] = useState(false);
  const chosen = parseDate(value);
  const [shown, setShown] = useState(() => chosen ?? new Date());
  const year = shown.getFullYear(),
    month = shown.getMonth();
  const now = new Date();
  const first = new Date(year, month, 1).getDay(),
    count = new Date(year, month + 1, 0).getDate();
  const from = Math.min(year, now.getFullYear() - 6),
    to = Math.max(year, now.getFullYear() + 6);
  const pick = (next: string) => {
    onValueChange(next);
    setOpen(false);
  };
  return (
    <Popover.Root
      open={open}
      onOpenChange={(v) => {
        if (v) setShown(chosen ?? new Date());
        setOpen(v);
      }}
    >
      <Popover.Trigger asChild>
        <Button type="button" variant="outline" className="ui-date-trigger" aria-label={label}>
          <span className={value ? "" : "is-empty"}>{value || "Pick a date"}</span>
          <CalendarDays size={15} />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="ui-date-content" sideOffset={5} align="start" collisionPadding={12}>
          <div className="ui-date-head">
            <Button type="button" variant="ghost" size="icon" aria-label="Previous month" onClick={() => setShown(new Date(year, month - 1, 1))}>
              <ChevronLeft size={15} />
            </Button>
            <Select aria-label="Month" value={String(month)} options={MONTHS.map((m, i) => ({ value: String(i), label: m }))} onValueChange={(m) => setShown(new Date(year, +m, 1))} />
            <Select
              aria-label="Year"
              value={String(year)}
              options={Array.from({ length: to - from + 1 }, (_, i) => ({ value: String(from + i), label: String(from + i) }))}
              onValueChange={(y) => setShown(new Date(+y, month, 1))}
            />
            <Button type="button" variant="ghost" size="icon" aria-label="Next month" onClick={() => setShown(new Date(year, month + 1, 1))}>
              <ChevronRight size={15} />
            </Button>
          </div>
          <div className="ui-date-grid">
            {DAYS.map((d) => (
              <small key={d}>{d}</small>
            ))}
            {Array.from({ length: first }, (_, i) => (
              <span key={"empty" + i} />
            ))}
            {Array.from({ length: count }, (_, i) => {
              const day = new Date(year, month, i + 1),
                text = formatDate(day);
              return (
                <Button
                  key={text}
                  type="button"
                  size="sm"
                  variant={text === value ? "default" : text === formatDate(now) ? "outline" : "ghost"}
                  aria-label={text}
                  aria-pressed={text === value}
                  onClick={() => pick(text)}
                >
                  {i + 1}
                </Button>
              );
            })}
          </div>
          <div className="ui-date-foot">
            <Button type="button" variant="ghost" size="sm" onClick={() => pick("")}>Clear</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => pick(formatDate(new Date()))}>Today</Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
