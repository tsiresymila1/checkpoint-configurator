import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { readArea, type MyArea } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";

type Value = MyArea & { change: (area: MyArea) => void };
const Context = createContext<Value | null>(null);

/** Loads once what every page shares, and again when the person comes back to the window. */
export function AreaProvider({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const [area, change] = useState<MyArea>();
  const [error, setError] = useState("");

  function load() {
    setError("");
    readArea().then(change, (reason: Error) => setError(reason.message));
  }
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);

  if (area) return <Context.Provider value={{ ...area, change }}>{children}</Context.Provider>;
  if (!error) return <p role="status" className="p-8">{t("Loading")}...</p>;
  return (
    <div role="alert" className="grid justify-items-start gap-4 p-8">
      <p>{t(error)}</p>
      <Button onClick={load}>{t("Try again")}</Button>
    </div>
  );
}

export function useArea() {
  const value = useContext(Context);
  if (!value) throw new Error("AreaProvider is missing");
  return value;
}
