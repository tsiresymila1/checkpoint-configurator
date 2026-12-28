import { X } from "lucide-react";
import { Link } from "react-router";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/features/client-area/language";
import ClientNav from "@/features/client-area/layout/client-nav";
import SiteList from "@/features/client-area/layout/site-list";

type Props = { drawer: boolean; onDrawerChange: (open: boolean) => void };

/** On the left of a computer, or in a drawer on a phone. */
export default function ClientSidebar({ drawer, onDrawerChange }: Props) {
  const { t } = useLanguage();
  const close = () => onDrawerChange(false);
  return (
    <>
      <aside className="sticky top-0 hidden h-screen overflow-y-auto bg-brand-navy px-3 py-5 text-white lg:block">
        <Logo />
        <ClientNav />
        <SiteList />
      </aside>
      <Dialog open={drawer} onOpenChange={onDrawerChange}>
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          className="top-0 left-0 block h-dvh w-64 max-w-none translate-x-0 translate-y-0 overflow-y-auto rounded-none border-0 bg-brand-navy! p-3 text-white!"
        >
          <DialogTitle className="sr-only">{t("Menu")}</DialogTitle>
          <button type="button" aria-label={t("Close the menu")} onClick={close} className="absolute top-3 right-3 grid size-10 place-items-center">
            <X size={18} />
          </button>
          <Logo onClick={close} />
          <ClientNav onNavigate={close} />
          <SiteList onNavigate={close} />
        </DialogContent>
      </Dialog>
    </>
  );
}

const Logo = ({ onClick }: { onClick?: () => void }) => (
  <Link to="/my" onClick={onClick} className="mb-6 inline-flex px-2">
    <img src="/brand/checkpoint-group-white.svg" alt="Checkpoint Group" className="w-36" />
  </Link>
);
