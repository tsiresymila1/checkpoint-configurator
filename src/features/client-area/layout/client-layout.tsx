import { useState } from "react";
import { Outlet } from "react-router";
import { AreaProvider } from "@/features/client-area/area";
import { LanguageProvider } from "@/features/client-area/language";
import ActingBar from "@/features/client-area/layout/acting-bar";
import ClientAppbar from "@/features/client-area/layout/client-appbar";
import ClientSidebar from "@/features/client-area/layout/client-sidebar";
import { useClientLook } from "@/features/client-area/layout/use-client-look";
import { NoticeProvider } from "@/features/client-area/ui/notice";

/** The frame of the client area: the design of the client portal, inside CPG Studio. */
export default function ClientLayout() {
  const [drawer, setDrawer] = useState(false);
  useClientLook();
  return (
    <LanguageProvider>
      <NoticeProvider>
        <AreaProvider>
          <div className="min-h-screen bg-background lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
            <ClientSidebar drawer={drawer} onDrawerChange={setDrawer} />
            <div className="min-w-0">
              <ActingBar />
              <ClientAppbar onOpenMenu={() => setDrawer(true)} />
              <main>
                <div className="mx-auto w-full max-w-7xl px-4 py-8 md:px-8">
                  <Outlet />
                </div>
              </main>
            </div>
          </div>
        </AreaProvider>
      </NoticeProvider>
    </LanguageProvider>
  );
}
