import { useLanguage } from "@/features/client-area/language";
import Tag from "@/features/client-area/ui/tag";
import type { Issue } from "@/features/jobs/types";

/** The state of a problem, said to the person who reported it. */
export default function IssueTag({ issue }: { issue: Issue }) {
  const { t } = useLanguage();
  if (issue.resolved) return <Tag tone="ok">{t("Resolved")}</Tag>;
  return issue.waiting_for === "client" ? (
    <Tag tone="wait">{t("Waiting for your answer")}</Tag>
  ) : (
    <Tag tone="off">{t("Waiting for Checkpoint")}</Tag>
  );
}
