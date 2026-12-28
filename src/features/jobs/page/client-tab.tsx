import EventsPanel from "@/features/jobs/events/events-panel";
import IssuesPanel from "@/features/jobs/issues/issues-panel";
import LabelsPanel from "@/features/jobs/labels/labels-panel";
import NotesPanel from "@/features/jobs/notes/notes-panel";
import OrdersPanel from "@/features/jobs/orders/orders-panel";
import type { TabProps } from "@/features/jobs/page/job-page";
import PaymentsPanel from "@/features/jobs/payments/payments-panel";

/** What the team exchanges with the client and the suppliers. */
export default function ClientTab({ job, change }: TabProps) {
  return (
    <div className="grid items-start gap-10 xl:grid-cols-2">
      <div className="grid gap-10">
        <IssuesPanel issues={job.issues} files={job.files} onChange={(issues) => change({ issues })} />
        <EventsPanel jobId={job.id} events={job.events} onChange={(events) => change({ events })} />
      </div>
      <div className="grid gap-10">
        <NotesPanel jobId={job.id} notes={job.notes} onChange={(notes) => change({ notes })} />
        <PaymentsPanel
          jobId={job.id}
          payments={job.payments}
          stages={job.stages}
          onChange={(payments) => change({ payments })}
        />
        <OrdersPanel jobId={job.id} orders={job.orders} files={job.files} onChange={(orders) => change({ orders })} />
        <LabelsPanel job={job} onChange={(labels) => change({ labels })} />
      </div>
    </div>
  );
}
