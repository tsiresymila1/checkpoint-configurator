import type { ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = { to: string; label?: string; className?: string; outline?: boolean; children: ReactNode };

/** A link that looks like a button. */
export function LinkButton({ to, label, outline, className, children }: Props) {
  const color = outline ? "text-foreground!" : "text-primary-foreground!";
  return (
    <Button asChild size="lg" variant={outline ? "outline" : "default"} className={cn("px-4", color, className)}>
      <Link to={to} aria-label={label}>
        {children}
      </Link>
    </Button>
  );
}

/** The link to a file, which the browser saves. */
export function DownloadButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button asChild size="lg" variant="outline" className="px-4 text-foreground!">
      <a href={href}>{children}</a>
    </Button>
  );
}

export function TextLink({ to, className, children }: Omit<Props, "label" | "outline">) {
  return (
    <Link to={to} className={cn("text-sm text-brand-aqua-ink! hover:underline", className)}>
      {children}
    </Link>
  );
}
