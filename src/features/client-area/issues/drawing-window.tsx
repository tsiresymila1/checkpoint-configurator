import Drawing from "@/features/client-area/issues/drawing";
import { useLanguage } from "@/features/client-area/language";
import Window from "@/features/client-area/ui/window";
import type { Issue } from "@/features/jobs/types";

type Props = { src: string; name: string; issue: Issue; onClose: () => void };

/** The drawing, with the reported problem marked on it. */
export default function DrawingWindow({ src, name, issue, onClose }: Props) {
  const { t } = useLanguage();
  const spot = issue.x !== null && issue.y !== null ? { x: issue.x, y: issue.y } : undefined;
  const title = issue.zone || t("Reported problem");
  return (
    <Window title={name} text={spot ? title : `${title} (${t("no exact position given")})`} width="medium" onClose={onClose}>
      <Drawing src={src} name={name} spot={spot} />
    </Window>
  );
}
