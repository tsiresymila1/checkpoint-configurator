import type { MyJob } from "@/features/client-area/client-api";
import IssueCard from "@/features/client-area/issues/issue-card";
import ReportButton from "@/features/client-area/issues/report-button";
import { useLanguage } from "@/features/client-area/language";
import { Empty } from "@/features/client-area/ui/card";
import type { Issue } from "@/features/jobs/types";

/** The problems of one project. */
export default function IssuesTab({ job, issues }: { job: MyJob; issues: Issue[] }) {
  const { t } = useLanguage();
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-[60ch] text-muted-foreground">
          {t("Something wrong on site? Tell us where, add a photo, and your Checkpoint team will follow up.")}
        </p>
        <ReportButton jobs={[job]} />
      </div>
      {!issues.length && <Empty title="No problem reported" text="Reports you send, with their follow-up, will appear here." />}
      {issues.map((issue) => (
        <IssueCard key={issue.id} issue={issue} />
      ))}
    </>
  );
}
