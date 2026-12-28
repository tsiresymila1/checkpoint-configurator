import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/features/client-area/language";
import ClientBrand from "@/features/client-area/layout/client-brand";
import ClientNav from "@/features/client-area/layout/client-nav";

type Props = {
  collapsed: boolean;
  onToggle: () => void;
  drawer: boolean;
  onDrawerChange: (open: boolean) => void;
};

/** On the left of a computer, or in a drawer on a phone. */
export default function ClientSidebar({ collapsed, onToggle, drawer, onDrawerChange }: Props) {
  const { t } = useLanguage();
  const close = () => onDrawerChange(false);
  const Toggle = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <>
      <aside className={`tools-sidebar ${collapsed ? "is-collapsed" : ""}`}>
        <Link to="/my" className="sidebar-brand">
          <ClientBrand />
        </Link>
        <Heading label={t(collapsed ? "Expand the menu" : "Collapse the menu")} onClick={onToggle}>
          <Toggle size={18} />
        </Heading>
        <ClientNav compact={collapsed} />
      </aside>
      <Dialog open={drawer} onOpenChange={onDrawerChange}>
        <DialogContent className="tools-mobile-drawer" showCloseButton={false} aria-describedby={undefined}>
          <DialogTitle className="sr-only">{t("Menu")}</DialogTitle>
          <Link to="/my" className="sidebar-brand" onClick={close}>
            <ClientBrand />
          </Link>
          <Heading label={t("Close the menu")} onClick={close}>
            <X size={18} />
          </Heading>
          <ClientNav onNavigate={close} />
        </DialogContent>
      </Dialog>
    </>
  );
}

type HeadingProps = { label: string; onClick: () => void; children: React.ReactNode };

function Heading({ label, onClick, children }: HeadingProps) {
  return (
    <div className="tools-sidebar-heading">
      <span className="tool-nav-label">Menu</span>
      <Button variant="ghost" size="icon" className="sidebar-toggle" aria-label={label} onClick={onClick}>
        {children}
      </Button>
    </div>
  );
}
