import type { ReactNode } from "react";

type Props = { title: string; action?: ReactNode; error?: string; children: ReactNode };

/** A titled block of the project page. */
export default function Panel({ title, action, error, children }: Props) {
  return (
    <section>
      <div className="flex min-h-9 items-center justify-between gap-3 border-b border-border pb-2">
        <h2 className="m-0 text-base font-medium">{title}</h2>
        {action}
      </div>
      {error && <p className="form-error mt-3" role="alert">{error}</p>}
      {children}
    </section>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="py-5 text-sm text-muted-foreground">{children}</p>
);
