import type { LucideIcon } from "lucide-react";
import { useLanguage } from "@/features/client-area/language";

type Props = { label: string; icon: LucideIcon; pressed?: boolean; disabled?: boolean; onClick?: () => void };

/** A button of the PDF reader: a picture, and its name for who points at it. */
export default function Tool({ label, icon: Icon, pressed, disabled, onClick }: Props) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      aria-label={t(label)}
      title={t(label)}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className="grid size-9 shrink-0 place-items-center rounded-md hover:bg-muted disabled:opacity-35 aria-pressed:bg-muted"
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}
