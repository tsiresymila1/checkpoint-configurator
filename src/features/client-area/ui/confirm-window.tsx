import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/features/client-area/language";
import Window from "@/features/client-area/ui/window";

type Props = { title: string; text: string; confirm: string; onConfirm: () => Promise<unknown>; onClose: () => void };

export default function ConfirmWindow({ title, text, confirm, onConfirm, onClose }: Props) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  return (
    <Window title={t(title)} text={t(text)} onClose={onClose}>
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="lg" onClick={onClose}>
          {t("Cancel")}
        </Button>
        <Button
          size="lg"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onConfirm();
          }}
        >
          {t(confirm)}
        </Button>
      </div>
    </Window>
  );
}
