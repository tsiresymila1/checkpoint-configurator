import { LoaderCircle } from "lucide-react";
import { useLanguage } from "@/features/client-area/language";

type Props = { text: string; percent?: number; className?: string };

/** What is being loaded, in words. It covers a frame that has `position: relative`. */
export default function Waiting({ text, percent, className = "" }: Props) {
  const { t } = useLanguage();
  const known = percent !== undefined && percent > 0 && percent < 100;
  return (
    <div role="status" className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center text-sm ${className}`}>
      <LoaderCircle aria-hidden className="size-6 animate-spin" />
      <span>{t(text)}{known && ` ${percent} %`}</span>
    </div>
  );
}

/** What is said when a file cannot be shown. */
export function Failed({ text, className = "" }: Omit<Props, "percent">) {
  const { t } = useLanguage();
  return <p role="alert" className={`absolute inset-0 grid place-items-center px-6 text-center text-sm ${className}`}>{t(text)}</p>;
}
