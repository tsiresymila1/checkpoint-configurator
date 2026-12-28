import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { MyJob } from "@/features/client-area/client-api";
import ReportWindow from "@/features/client-area/issues/report-window";
import { useLanguage } from "@/features/client-area/language";

/** "Report a problem", from anywhere. With several projects, the form starts with the choice of the project. */
export default function ReportButton({ jobs, outline }: { jobs: MyJob[]; outline?: boolean }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  if (!jobs.length) return null;
  return (
    <>
      <Button size="lg" variant={outline ? "outline" : "default"} className="px-4" onClick={() => setOpen(true)}>
        <TriangleAlert aria-hidden /> {t("Report a problem")}
      </Button>
      {open && <ReportWindow jobs={jobs} onClose={() => setOpen(false)} />}
    </>
  );
}
