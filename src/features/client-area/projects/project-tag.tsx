import type { MyJob } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { isRunning } from "@/features/client-area/projects/progress";
import Tag from "@/features/client-area/ui/tag";

export default function ProjectTag({ job }: { job: MyJob }) {
  const { t } = useLanguage();
  return isRunning(job) ? <Tag tone="ok">{t("In progress")}</Tag> : <Tag tone="off">{t("Completed")}</Tag>;
}
