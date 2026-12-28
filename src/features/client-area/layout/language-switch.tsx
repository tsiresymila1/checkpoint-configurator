import { useLanguage, type Language } from "@/features/client-area/language";

const LANGUAGES: [Language, string][] = [["en", "English"], ["fr", "Français"]];

export default function LanguageSwitch() {
  const { t, language, setLanguage } = useLanguage();
  return (
    <div role="group" aria-label={t("Language")} className="mr-1 flex rounded-md border border-border p-0.5 text-xs font-medium">
      {LANGUAGES.map(([code, name]) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-label={name}
          aria-pressed={language === code}
          onClick={() => setLanguage(code)}
          className="h-8 min-w-9 rounded-sm px-2 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
