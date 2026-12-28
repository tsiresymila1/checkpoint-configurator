import { Inbox } from "lucide-react";
import { Link } from "react-router";
import { useArea } from "@/features/client-area/area";
import IssueCard from "@/features/client-area/issues/issue-card";
import { useLanguage } from "@/features/client-area/language";
import PaymentNotice from "@/features/client-area/payments/payment-notice";

/** Late payments, questions of the team, and orders to confirm. */
export default function WaitingForYou() {
  const { t } = useLanguage();
  const { jobs, ...area } = useArea();
  const jobOf = (id: string) => jobs.find((job) => job.id === id)!;
  const payments = area.payments.filter((payment) => payment.state === "late");
  const issues = area.issues.filter((issue) => issue.waiting_for === "client");
  const orders = area.orders.filter((order) => order.status === "sent");
  if (!payments.length && !issues.length && !orders.length) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-lg font-semibold">{t("Waiting for you")}</h2>
      {payments.map((payment) => (
        <PaymentNotice key={payment.id} payment={payment} job={jobOf(payment.job_id)} linked />
      ))}
      {issues.map((issue) => (
        <IssueCard key={issue.id} issue={issue} job={jobOf(issue.job_id)} />
      ))}
      {orders.map((order) => (
        <Link
          key={order.id}
          to="/my/orders"
          className="mb-3 flex items-center gap-4 rounded-lg border border-border bg-card p-5 hover:border-ring"
        >
          <Inbox aria-hidden className="size-5 text-brand-aqua-ink" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{t("Order {number} to confirm", { number: order.number })}</span>
            <span className="text-xs text-muted-foreground">{order.title}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}
