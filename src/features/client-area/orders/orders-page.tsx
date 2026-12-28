import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useArea } from "@/features/client-area/area";
import { confirmOrder, type MyOrder } from "@/features/client-area/client-api";
import FileRow from "@/features/client-area/documents/file-row";
import ReportButton from "@/features/client-area/issues/report-button";
import { useLanguage } from "@/features/client-area/language";
import { placeOf } from "@/features/client-area/projects/progress";
import { Empty, Quiet } from "@/features/client-area/ui/card";
import { useNotice } from "@/features/client-area/ui/notice";
import PageHead from "@/features/client-area/ui/page-head";
import Tag from "@/features/client-area/ui/tag";

const STATUS = {
  sent: { tone: "wait", label: "To confirm" },
  confirmed: { tone: "ok", label: "Confirmed" },
  delivered: { tone: "off", label: "Delivered" },
} as const;

/** The material orders of a supplier, with the documents of each one. */
export default function OrdersPage() {
  const { orders } = useArea();
  return (
    <>
      <PageHead title="Orders" text="Material orders from Checkpoint, with the drawings and documents that go with each one." />
      {!orders.length && <Empty title="No order yet" text="Orders Checkpoint sends you appear here." />}
      {orders.map((order) => (
        <Order key={order.id} order={order} />
      ))}
    </>
  );
}

function Order({ order }: { order: MyOrder }) {
  const { t, date } = useLanguage();
  const { jobs, files, change } = useArea();
  const notify = useNotice();
  const [busy, setBusy] = useState(false);
  const job = jobs.find((item) => item.id === order.job_id)!;
  const own = files.filter((file) => order.file_ids.includes(file.id));
  const { tone, label } = STATUS[order.status];

  function confirm() {
    setBusy(true);
    confirmOrder(order.id)
      .then(change)
      .then(() => notify("Thank you. Checkpoint sees that you confirmed."), (reason: Error) => notify(reason.message))
      .finally(() => setBusy(false));
  }

  return (
    <article className="mb-4 rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            {order.number} <Tag tone={tone}>{t(label)}</Tag>
          </h2>
          <p className="mt-0.5">{order.title}</p>
          <p className="text-xs text-muted-foreground">
            {[job.name, placeOf(job), t("ordered {date}", { date: date(order.ordered_on) })].join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {order.status === "sent" && (
            <Button size="lg" className="px-4" disabled={busy} onClick={confirm}>
              <Check aria-hidden /> {t("Confirm receipt")}
            </Button>
          )}
          <ReportButton jobs={[job]} outline />
        </div>
      </div>
      <div className="mt-3">
        {!own.length && <Quiet>{t("No document attached to this order yet.")}</Quiet>}
        {own.map((file) => (
          <FileRow key={file.id} file={file} />
        ))}
      </div>
    </article>
  );
}
