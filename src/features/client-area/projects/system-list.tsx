import { useLanguage } from "@/features/client-area/language";
import type { System } from "@/features/jobs/types";

export default function SystemList({ systems }: { systems: System[] }) {
  const { t } = useLanguage();
  return (
    <ul>
      {systems.map((system) => (
        <li key={system.id} className="flex flex-wrap items-center gap-3 border-t border-border py-3 first:border-t-0 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <span className="block font-medium">{system.name}</span>
            {system.detail && <span className="text-xs text-muted-foreground">{system.detail}</span>}
          </div>
          {system.quantity && (
            <span className="text-sm text-muted-foreground">{t("Quantity: {n}", { n: system.quantity })}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
