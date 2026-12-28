import type { ReactNode } from "react";
import LanguageSwitch from "@/features/client-area/layout/language-switch";
import { useClientLook } from "@/features/client-area/layout/use-client-look";
import { useLanguage } from "@/features/client-area/language";

/** What the client portal is, on the left, and the form on the right. */
export default function WelcomeFrame({ children }: { children: ReactNode }) {
  useClientLook();
  const { t } = useLanguage();
  return (
    <div className="grid min-h-screen md:grid-cols-[5fr_6fr]">
      <aside className="flex flex-col justify-between gap-8 border-b-4 border-brand-aqua bg-brand-navy p-6 text-white md:border-r-6 md:border-b-0 md:p-12">
        <img src="/brand/checkpoint-group-white.svg" alt="Checkpoint Group" className="w-48" />
        <div className="max-md:hidden">
          <h2 className="max-w-[18ch] text-3xl! font-semibold lg:text-4xl!">{t("Your equipment, its documents and training in one place.")}</h2>
          <p className="mt-4 max-w-[38ch] opacity-85">
            {t("Drawings, manuals, videos and site instructions for every project we delivered to you.")}
          </p>
        </div>
        <a href="https://www.checkpointgroup.ca" className="text-sm opacity-80 hover:underline max-md:hidden">checkpointgroup.ca</a>
      </aside>
      <div className="relative grid place-items-center bg-card px-4 py-16">
        <div className="absolute top-4 right-4">
          <LanguageSwitch />
        </div>
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
