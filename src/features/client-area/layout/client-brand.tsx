import { useAuth } from "@/features/auth/auth-provider";
import { useLanguage } from "@/features/client-area/language";
import { isPartner } from "@/features/client-area/roles";

/** The logo, and which entrance this is. `inverse` is for the dark sidebar. */
export default function ClientBrand({ inverse = true }: { inverse?: boolean }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  return (
    <span className={`cpg-brand ${inverse ? "cpg-brand--inverse" : ""}`}>
      <span className="cpg-symbol" aria-hidden>
        <img src={inverse ? "/brand/cpg-symbol-white.png" : "/brand/cpg-symbol.jpg"} alt="" />
      </span>
      <span className="cpg-wordmark text-base! leading-tight!">
        Checkpoint Group
        <span className="block font-sans text-xs opacity-80">{t(isPartner(user!) ? "Partner area" : "Client area")}</span>
      </span>
    </span>
  );
}
