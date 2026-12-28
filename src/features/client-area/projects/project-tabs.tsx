import type { ReactNode } from "react";
import type { User } from "@/features/auth/auth-provider";
import { useArea } from "@/features/client-area/area";
import type { MyArea, MyJob } from "@/features/client-area/client-api";
import DocumentsTab from "@/features/client-area/documents/documents-tab";
import { isDocument, isModel3d, isVideo } from "@/features/client-area/documents/file-kinds";
import SiteHistory from "@/features/client-area/history/site-history";
import IssuesTab from "@/features/client-area/issues/issues-tab";
import ThreeD from "@/features/client-area/models/three-d";
import NoteList from "@/features/client-area/notes/note-list";
import PaymentsTab from "@/features/client-area/payments/payments-tab";
import Summary from "@/features/client-area/projects/summary";
import { isPartner } from "@/features/client-area/roles";
import ToolsTab from "@/features/client-area/tools/tools-tab";
import type { Tab } from "@/features/client-area/ui/tabs";
import VideoGrid from "@/features/client-area/videos/video-grid";

/** One project, and everything of the area that belongs to it. */
export type Parts = { job: MyJob } & Pick<MyArea, "files" | "notes" | "issues" | "payments" | "events">;

export function useProjectParts(job: MyJob): Parts {
  const area = useArea();
  const own = <Row extends { job_id: string }>(rows: Row[]) => rows.filter((row) => row.job_id === job.id);
  return {
    job,
    files: own(area.files),
    notes: own(area.notes),
    issues: own(area.issues),
    payments: own(area.payments),
    events: own(area.events),
  };
}

/** What each role finds on the page of a project. */
export function tabsOf(parts: Parts, user: User): (Tab & { content: ReactNode })[] {
  const { job, files, notes, issues, payments, events } = parts;
  const partner = isPartner(user);
  const [documents, videos, models] = [isDocument, isVideo, isModel3d].map((kind) => files.filter(kind));
  const late = payments.filter((payment) => payment.state === "late");
  return [
    { key: "summary", label: "Summary", content: <Summary {...parts} files={documents} /> },
    { key: "documents", label: "Documents", count: documents.length, content: <DocumentsTab job={job} files={documents} /> },
    { key: "videos", label: "Videos", count: videos.length, content: <VideoGrid files={videos} /> },
    ...(user.role === "subcontractor"
      ? []
      : [{ key: "3d", label: "3D view", count: models.length, content: <ThreeD files={models} /> }]),
    { key: "instructions", label: "Instructions", count: notes.length, content: <NoteList notes={notes} /> },
    { key: "issues", label: "Issues", count: issues.length, content: <IssuesTab job={job} issues={issues} /> },
    ...(payments.length
      ? [{ key: "payments", label: "Payments", count: late.length, content: <PaymentsTab job={job} payments={payments} /> }]
      : []),
    ...(partner ? [] : [{ key: "history", label: "History", content: <SiteHistory jobs={[job]} events={events} files={documents} /> }]),
    { key: "tools", label: "Tools", content: <ToolsTab job={job} /> },
  ];
}
