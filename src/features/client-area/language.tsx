import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { FRENCH } from "@/features/client-area/french";
import { showSize } from "@/features/jobs/files/file-kinds";

export type Language = "en" | "fr";
const KEY = "checkpoint.language";

function firstLanguage(): Language {
  const chosen = localStorage.getItem(KEY) ?? navigator.language;
  return chosen.startsWith("fr") ? "fr" : "en";
}

/** The English text is the key. A text without a translation, such as a name, stays as it is. */
function translate(language: Language, text: string, values: Record<string, string | number> = {}) {
  const found = language === "fr" ? (FRENCH[text] ?? text) : text;
  return found.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
}

/** "2026-12-28" written for the reader. The day is never moved by the time zone of the browser. */
function writeDate(language: Language, day: string) {
  const format = { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" } as const;
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(`${language}-CA`, format);
}

/** 1300000 as "1.3 MB", or "1,3 Mo" in French. */
function writeSize(language: Language, bytes: number) {
  const size = showSize(bytes);
  return language === "fr" ? size.replace(".", ",").replace("B", "o") : size;
}

type Value = { language: Language; setLanguage: (language: Language) => void };
const Context = createContext<Value | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, choose] = useState(firstLanguage);
  useEffect(() => {
    document.documentElement.lang = language;
    return () => void (document.documentElement.lang = "en"); // CPG Studio itself is in English
  }, [language]);
  function setLanguage(next: Language) {
    localStorage.setItem(KEY, next);
    choose(next);
  }
  return <Context.Provider value={{ language, setLanguage }}>{children}</Context.Provider>;
}

export function useLanguage() {
  const value = useContext(Context);
  if (!value) throw new Error("LanguageProvider is missing");
  const { language } = value;
  return {
    ...value,
    t: (text: string, values?: Record<string, string | number>) => translate(language, text, values),
    date: (day: string) => writeDate(language, day),
    size: (bytes: number) => writeSize(language, bytes),
  };
}
