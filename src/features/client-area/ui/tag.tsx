import type { ReactNode } from "react";

const TONES = {
  ok: "bg-brand-aqua/18 text-brand-aqua-ink",
  wait: "bg-amber-400/25 text-amber-800 dark:text-amber-300",
  off: "bg-muted text-muted-foreground",
};
export type Tone = keyof typeof TONES;

/** A state in one or two words. */
export default function Tag({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex w-fit shrink-0 items-center rounded-full px-2 py-0.5 font-sans text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}
