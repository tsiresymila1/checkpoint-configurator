import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const WIDTHS = { small: "sm:max-w-md", medium: "sm:max-w-3xl", large: "w-[calc(100vw-1rem)] sm:max-w-6xl" };

type Props = { title: string; text?: string; width?: keyof typeof WIDTHS; onClose: () => void; children: ReactNode };

/** A window over the page. Show it only while it is open. */
export default function Window({ title, text, width = "small", onClose, children }: Props) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={text ? undefined : ""}
        className={cn("max-h-[calc(100dvh-1rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto", WIDTHS[width])}
      >
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug! break-words">{title}</DialogTitle>
          {text && <DialogDescription>{text}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
