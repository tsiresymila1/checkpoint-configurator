import { Link } from "react-router";
import IssueTag from "@/features/client-area/issues/issue-tag";
import { useLanguage } from "@/features/client-area/language";
import type { Issue } from "@/features/jobs/types";

/** A problem in two lines, which opens the whole exchange. */
export default function IssueLine({ issue, to }: { issue: Issue; to: string }) {
  const { t } = useLanguage();
  const text = (issue.waiting_for === "client" && issue.messages.at(-1)?.text) || issue.text;
  return (
    <Link to={to} className="block border-t border-border py-3 first-of-type:border-t-0 first-of-type:pt-0 hover:underline">
      <span className="flex flex-wrap items-center gap-2 font-medium">
        {issue.zone || t("Reported problem")} <IssueTag issue={issue} />
      </span>
      <span className="line-clamp-2 text-xs text-muted-foreground">{text}</span>
    </Link>
  );
}
