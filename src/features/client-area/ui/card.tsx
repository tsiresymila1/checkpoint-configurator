import type { ReactNode } from "react";
import { useLanguage } from "@/features/client-area/language";
import { cn } from "@/lib/utils";

type CardProps = { title?: string; className?: string; children: ReactNode };

/** A white block of a page. */
export default function Card({ title, className, children }: CardProps) {
  const { t } = useLanguage();
  return (
    <section className={cn("rounded-lg border border-border bg-card p-5", className)}>
      {title && <h2 className="mb-3 text-lg font-semibold">{t(title)}</h2>}
      {children}
    </section>
  );
}

/** What a page says when it has nothing to show yet. */
export function Empty({ title, text }: { title: string; text: string }) {
  const { t } = useLanguage();
  return (
    <div className="rounded-lg border border-dashed border-border px-4 py-12 text-center">
      <h3 className="text-base font-semibold">{t(title)}</h3>
      <p className="mx-auto mt-1 mb-4 max-w-md text-muted-foreground">{t(text)}</p>
    </div>
  );
}

export const Quiet = ({ children }: { children: ReactNode }) => <p className="text-muted-foreground">{children}</p>;
