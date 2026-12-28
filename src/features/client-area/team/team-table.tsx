import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Account } from "@/features/accounts/account-api";
import { useAuth } from "@/features/auth/auth-provider";
import { useArea } from "@/features/client-area/area";
import { useLanguage } from "@/features/client-area/language";
import { ROLE_NAMES } from "@/features/client-area/roles";
import Tag from "@/features/client-area/ui/tag";

const STATUS = {
  active: { tone: "ok", label: "Active" },
  invited: { tone: "wait", label: "Invited" },
  disabled: { tone: "off", label: "Disabled" },
} as const;

type Props = { people: Account[]; onEdit: (person: Account) => void; onLink: (person: Account) => void };

export default function TeamTable({ people, onEdit, onLink }: Props) {
  const { t } = useLanguage();
  return (
    <div className="relative overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border">
          <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-medium">
            <th>{t("Name")}</th>
            <th>{t("Role")}</th>
            <th className="max-lg:hidden">{t("Projects")}</th>
            <th>{t("Status")}</th>
            <th><span className="sr-only">{t("Actions")}</span></th>
          </tr>
        </thead>
        <tbody>
          {people.map((person) => (
            <Row key={person.id} person={person} onEdit={() => onEdit(person)} onLink={() => onLink(person)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ person, onEdit, onLink }: { person: Account; onEdit: () => void; onLink: () => void }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { jobs } = useArea();
  const { tone, label } = STATUS[person.status];
  const opened = jobs.filter((job) => person.job_ids.includes(job.id)).map((job) => job.name);
  return (
    <tr className="border-t border-border first:border-t-0 [&>td]:px-4 [&>td]:py-3">
      <td>
        <span className="block font-medium">{person.name}</span>
        <span className="text-xs text-muted-foreground">{person.email}</span>
      </td>
      <td>{t(ROLE_NAMES[person.role])}</td>
      <td className="max-lg:hidden">{person.role === "client_admin" ? t("All") : opened.join(", ") || t("None")}</td>
      <td><Tag tone={tone}>{t(label)}</Tag></td>
      <td>
        {person.id !== user!.id && (
          <div className="flex justify-end gap-1.5">
            {person.status === "invited" && (
              <Button variant="ghost" size="lg" className="px-3" onClick={onLink}>
                <Link2 aria-hidden /> {t("New link")}
              </Button>
            )}
            <Button variant="outline" size="lg" className="px-4" onClick={onEdit}>{t("Edit")}</Button>
          </div>
        )}
      </td>
    </tr>
  );
}
