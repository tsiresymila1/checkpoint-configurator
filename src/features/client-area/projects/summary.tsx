import FileRow from "@/features/client-area/documents/file-row";
import IssueLine from "@/features/client-area/issues/issue-line";
import { useLanguage } from "@/features/client-area/language";
import { NoteCard } from "@/features/client-area/notes/note-list";
import PaymentNotice from "@/features/client-area/payments/payment-notice";
import LifeCycle from "@/features/client-area/projects/life-cycle";
import type { Parts } from "@/features/client-area/projects/project-tabs";
import SystemList from "@/features/client-area/projects/system-list";
import TaskList from "@/features/client-area/projects/task-list";
import Timeline from "@/features/client-area/projects/timeline";
import Card, { Quiet } from "@/features/client-area/ui/card";
import { TextLink } from "@/features/client-area/ui/links";

const SHOWN_FILES = 4;

/** Where the project is, what is being done, and what needs attention. */
export default function Summary({ job, files, notes, issues, payments }: Parts) {
  const { t, date } = useLanguage();
  const { stages, systems, tasks, delivered, delivered_on } = job;
  const important = notes.filter((note) => note.important).slice(0, 2);
  const open = issues.filter((issue) => !issue.resolved).slice(0, 3);
  const none = delivered_on
    ? t("This project was delivered on {date}.", { date: date(delivered_on) })
    : delivered
      ? t("This project was delivered.")
      : t("Your Checkpoint team will add the stages and the dates here.");
  return (
    <>
      {payments.filter((payment) => payment.state === "late").map((payment) => (
        <PaymentNotice key={payment.id} payment={payment} job={job} linked />
      ))}
      {stages.length > 0 && (
        <Card title="Where your project is" className="mb-6">
          <LifeCycle stages={stages} payments={payments} />
        </Card>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="grid gap-6">
          {!job.by_order && (
            <Card title="Stages in detail">
              {stages.length ? <Timeline stages={stages} payments={payments} tasks={tasks} /> : <Quiet>{none}</Quiet>}
            </Card>
          )}
          {systems.length > 0 && (
            <Card title={delivered ? "Delivered systems" : "Systems of this project"}>
              <SystemList systems={systems} />
            </Card>
          )}
        </div>
        <div className="grid gap-6">
          {important.length > 0 && (
            <div>
              {important.map((note) => (
                <NoteCard key={note.id} note={note} />
              ))}
            </div>
          )}
          {tasks.length > 0 && (
            <Card title="Tasks">
              <TaskList tasks={tasks} />
            </Card>
          )}
          {open.length > 0 && (
            <Card title="Reported problems">
              {open.map((issue) => (
                <IssueLine key={issue.id} issue={issue} to="?tab=issues" />
              ))}
            </Card>
          )}
          <Card title="Latest documents">
            {!files.length && <Quiet>{t("Documents appear here as soon as your Checkpoint team shares them.")}</Quiet>}
            {files.slice(0, SHOWN_FILES).map((file) => (
              <FileRow key={file.id} file={file} compact />
            ))}
            {files.length > SHOWN_FILES && (
              <TextLink to="?tab=documents" className="mt-3 inline-block">{t("All documents")}</TextLink>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
