import type { ReactNode } from "react";
import { useLanguage } from "@/features/client-area/language";

type Props = { title: string; text?: string; children?: ReactNode };

/** The title of a page, and its main action on the right. */
export default function PageHead({ title, text, children }: Props) {
  const { t } = useLanguage();
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl! md:text-[1.75rem]!">{t(title)}</h1>
        {text && <p className="mt-1 max-w-[75ch] text-muted-foreground">{t(text)}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}
