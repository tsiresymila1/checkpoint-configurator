import { useEffect, useState } from "react";
import { Outlet, useOutletContext } from "react-router";
import { Button } from "@/components/ui/button";
import { readArea, type MyArea } from "@/features/client-area/client-api";
import { LanguageProvider, useLanguage } from "@/features/client-area/language";
import ClientAppbar from "@/features/client-area/layout/client-appbar";
import ClientSidebar from "@/features/client-area/layout/client-sidebar";

const COLLAPSED = "checkpoint.sidebar.collapsed"; // the same choice as in CPG Studio

/** The frame of the client area: the same sidebar and top bar as the team, with its own menu. */
export default function ClientLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED) === "true");
  const [drawer, setDrawer] = useState(false);
  useEffect(() => localStorage.setItem(COLLAPSED, String(collapsed)), [collapsed]);
  return (
    <LanguageProvider>
      <div className={`app-shell tools-layout ${collapsed ? "sidebar-collapsed" : ""}`}>
        <ClientAppbar onOpenMenu={() => setDrawer(true)} />
        <ClientSidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed((now) => !now)}
          drawer={drawer}
          onDrawerChange={setDrawer}
        />
        <main>
          <div className="workspace-page">
            <Content />
          </div>
        </main>
      </div>
    </LanguageProvider>
  );
}

/** Loads once what the pages share. */
function Content() {
  const { t } = useLanguage();
  const [area, setArea] = useState<MyArea>();
  const [error, setError] = useState("");

  function load() {
    setError("");
    readArea().then(setArea, (reason: Error) => setError(reason.message));
  }
  useEffect(load, []);

  if (error)
    return (
      <div role="alert" className="grid justify-items-start gap-4">
        <p>{t(error)}</p>
        <Button onClick={load}>{t("Try again")}</Button>
      </div>
    );
  if (!area) return <p role="status">{t("Loading")}...</p>;
  return <Outlet context={area} />;
}

export const useArea = () => useOutletContext<MyArea>();
