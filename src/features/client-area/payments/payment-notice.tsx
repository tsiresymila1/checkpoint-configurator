import { CreditCard } from "lucide-react";
import { Link } from "react-router";
import type { MyJob } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import type { Payment } from "@/features/jobs/types";

type Props = { payment: Payment; job: MyJob; linked?: boolean };

/** What the client must know first: a payment past its date, and the stage that waits for it. */
export default function PaymentNotice({ payment, job, linked }: Props) {
  const { t, date, money } = useLanguage();
  const stage = job.stages.find((item) => item.id === payment.stage_id);
  const facts = [job.name, payment.number, t("due {date}", { date: date(payment.due_on) })].filter(Boolean).join(" · ");
  const content = (
    <>
      <CreditCard aria-hidden className="mt-0.5 size-5 text-amber-600" />
      <span className="min-w-0">
        <span className="block font-heading font-semibold">
          {t("Payment not received: {name}, {amount}", { name: t(payment.label), amount: money(payment.cents) })}
        </span>
        <span className="mt-1 block text-sm">
          {facts}
          {stage && `. ${t("The stage “{name}” starts once it is received.", { name: t(stage.name) })}`}
        </span>
      </span>
    </>
  );
  const box = "mb-3 flex gap-4 rounded-lg border border-amber-500 bg-amber-400/10 p-5";
  return linked ? (
    <Link to={`/my/projects/${job.id}?tab=payments`} className={box}>{content}</Link>
  ) : (
    <div className={box}>{content}</div>
  );
}
