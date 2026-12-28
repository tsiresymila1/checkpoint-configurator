import type { MyJob } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import PaymentNotice from "@/features/client-area/payments/payment-notice";
import Tag from "@/features/client-area/ui/tag";
import type { Payment } from "@/features/jobs/types";

const sum = (payments: Payment[]) => payments.reduce((total, payment) => total + payment.cents, 0);

export default function PaymentsTab({ job, payments }: { job: MyJob; payments: Payment[] }) {
  const { t, money } = useLanguage();
  const paid = payments.filter((payment) => payment.paid_on);
  return (
    <>
      {payments.filter((payment) => payment.state === "late").map((payment) => (
        <PaymentNotice key={payment.id} payment={payment} job={job} />
      ))}
      <div className="relative overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border">
            <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-medium">
              <th>{t("Payment")}</th>
              <th className="text-right!">{t("Amount")}</th>
              <th>{t("Due")}</th>
              <th>{t("Status")}</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => (
              <Row key={payment.id} payment={payment} job={job} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {t("{paid} received out of {total}.", { paid: money(sum(paid)), total: money(sum(payments)) })}
      </p>
    </>
  );
}

function Row({ payment, job }: { payment: Payment; job: MyJob }) {
  const { t, date, money } = useLanguage();
  const stage = job.stages.find((item) => item.id === payment.stage_id);
  const facts = [payment.number, stage && t("needed for the stage “{name}”", { name: t(stage.name) })];
  return (
    <tr className="border-t border-border first:border-t-0 [&>td]:px-4 [&>td]:py-3">
      <td>
        <span className="block font-medium">{t(payment.label)}</span>
        <span className="text-xs text-muted-foreground">{facts.filter(Boolean).join(" · ")}</span>
      </td>
      <td className="text-right whitespace-nowrap tabular-nums">{money(payment.cents)}</td>
      <td className="whitespace-nowrap">{date(payment.due_on)}</td>
      <td>
        {payment.state === "paid" && <Tag tone="ok">{t("Received {date}", { date: date(payment.paid_on!) })}</Tag>}
        {payment.state === "late" && <Tag tone="wait">{t("Not received, past due")}</Tag>}
        {payment.state === "due" && <Tag tone="off">{t("To come")}</Tag>}
      </td>
    </tr>
  );
}
