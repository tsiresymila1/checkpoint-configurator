import { Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { linkAddress, type PrivateLink } from "@/features/accounts/account-api";
import { useLanguage } from "@/features/client-area/language";
import Window from "@/features/client-area/ui/window";

/** The private link of an invitation. It is shown once. */
export default function LinkWindow({ link, onClose }: { link: PrivateLink; onClose: () => void }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const address = linkAddress(link);
  const copy = () => void navigator.clipboard.writeText(address).then(() => setCopied(true));
  return (
    <Window
      title={t(link.emailed ? "The email is on its way" : "Send this link to the person")}
      text={t("It lets them choose their password. It works once, for 14 days, and is not shown again.")}
      onClose={onClose}
    >
      <Input readOnly value={address} aria-label={t("Private link")} onFocus={(event) => event.target.select()} className="h-10" />
      <Button size="lg" onClick={copy}>
        <Copy aria-hidden /> {t(copied ? "Copied" : "Copy the link")}
      </Button>
    </Window>
  );
}
