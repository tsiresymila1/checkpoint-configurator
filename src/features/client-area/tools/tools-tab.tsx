import type { MyJob } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import PersonalNote from "@/features/client-area/tools/personal-note";
import SketchPad from "@/features/client-area/tools/sketch-pad";
import Card from "@/features/client-area/ui/card";

export default function ToolsTab({ job }: { job: MyJob }) {
  const { t } = useLanguage();
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card title="Sketch pad">
        <p className="mb-3 text-sm text-muted-foreground">
          {t("Draw a quick sketch or mark a layout, then send it to your Checkpoint team.")}
        </p>
        <SketchPad job={job} />
      </Card>
      <Card title="My notes">
        <p className="mb-3 text-sm text-muted-foreground">{t("Private to you. Not shared with anyone.")}</p>
        <PersonalNote job={job} />
      </Card>
    </div>
  );
}
