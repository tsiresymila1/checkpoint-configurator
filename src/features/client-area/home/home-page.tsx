import { useAuth } from "@/features/auth/auth-provider";
import { useArea } from "@/features/client-area/area";
import CurrentProjects from "@/features/client-area/home/current-projects";
import WaitingForYou from "@/features/client-area/home/waiting-for-you";
import WhatIsNew from "@/features/client-area/home/what-is-new";
import IssueLine from "@/features/client-area/issues/issue-line";
import ReportButton from "@/features/client-area/issues/report-button";
import { useLanguage } from "@/features/client-area/language";
import Card, { Quiet } from "@/features/client-area/ui/card";
import PageHead from "@/features/client-area/ui/page-head";

/** It answers, in this order: what do you need from me, where is my project, what is new, what happened to my reports. */
export default function HomePage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { company, jobs } = useArea();
  return (
    <>
      <PageHead title={t("Hello {name}", { name: user!.name.split(" ")[0] })} text={company}>
        <ReportButton jobs={jobs} />
      </PageHead>
      <WaitingForYou />
      <CurrentProjects />
      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <WhatIsNew />
        <ReportedProblems />
      </div>
    </>
  );
}

const SHOWN_ISSUES = 4;

function ReportedProblems() {
  const { t } = useLanguage();
  const following = useArea().issues.filter((issue) => issue.waiting_for !== "client");
  const shown = following.sort((a, b) => Number(a.resolved) - Number(b.resolved)).slice(0, SHOWN_ISSUES);
  return (
    <Card title="Your reported problems">
      {!shown.length && (
        <Quiet>{t("Nothing in progress. If something is wrong on site, report it: your Checkpoint team follows it up here.")}</Quiet>
      )}
      {shown.map((issue) => (
        <IssueLine key={issue.id} issue={issue} to="/my/issues" />
      ))}
    </Card>
  );
}
