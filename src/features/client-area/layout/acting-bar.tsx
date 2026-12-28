import { useState } from "react";
import { Button } from "@/components/ui/button";
import { goBack } from "@/features/accounts/account-api";
import { useAuth } from "@/features/auth/auth-provider";
import { useLanguage } from "@/features/client-area/language";

/** Always on top while an administrator sees the area as someone else. */
export default function ActingBar() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [error, setError] = useState("");
  if (!user?.opened_by) return null;
  return (
    <div role="status" className="sticky top-0 z-40 flex flex-wrap items-center gap-3 bg-brand-navy px-4 py-2 text-sm text-white md:px-8">
      <p className="min-w-0 flex-1">
        {error ? t(error) : t("You see the area as {name}. What you do here is done in their name.", { name: user.name })}
      </p>
      <Button variant="secondary" onClick={() => void goBack().catch((reason: Error) => setError(reason.message))}>
        {t("Back to my account")}
      </Button>
    </div>
  );
}
