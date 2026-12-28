import { CircleCheck } from "lucide-react";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useLanguage } from "@/features/client-area/language";

const Context = createContext<(text: string) => void>(() => undefined);
const SHOWN_FOR = 6000;

/** Says at the bottom of the page that something worked. */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const [notice, setNotice] = useState<{ text: string }>();
  function notify(text: string) {
    const next = { text };
    setNotice(next);
    setTimeout(() => setNotice((now) => (now === next ? undefined : now)), SHOWN_FOR);
  }
  return (
    <Context.Provider value={notify}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex justify-center">
        {notice && (
          <p className="fade-in flex items-center gap-2.5 rounded-lg border border-border bg-card px-4 py-3 text-sm shadow-lg">
            <CircleCheck aria-hidden className="size-5 text-brand-aqua-ink" /> {t(notice.text)}
          </p>
        )}
      </div>
    </Context.Provider>
  );
}

export const useNotice = () => useContext(Context);
