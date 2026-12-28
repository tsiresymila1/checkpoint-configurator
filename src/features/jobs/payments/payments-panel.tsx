import FormDialog from "@/components/form-dialog";
import { partApi } from "@/features/jobs/page/part-api";
import PartPanel, { type FormProps } from "@/features/jobs/page/part-panel";
import type { Payment, Stage } from "@/features/jobs/types";
import { showDate, today } from "@/lib/dates";

type PaymentInput = Omit<Payment, "id" | "job_id" | "state">;
const { save, remove } = partApi<Payment, PaymentInput>("payments");

const showMoney = (cents: number) => (cents / 100).toLocaleString("en-CA", { style: "currency", currency: "CAD" });

type Props = { jobId: string; payments: Payment[]; stages: Stage[]; onChange: (payments: Payment[]) => void };

/** What the client has to pay. A stage cannot be finished while its payment is not received. */
export default function PaymentsPanel({ jobId, payments, stages, onChange }: Props) {
  const lineOf = ({ id, state, job_id: _, ...payment }: Payment) => {
    const { label, number, cents, due_on, paid_on, stage_id } = payment;
    const stage = stages.find((item) => item.id === stage_id);
    return {
      title: `${label}, ${showMoney(cents)}`,
      alert: state === "late" && `Not received, due ${showDate(due_on)}`,
      facts: [
        paid_on && `Received ${showDate(paid_on)}`,
        state === "due" && `Due ${showDate(due_on)}`,
        number,
        stage && `Needed to finish "${stage.name}"`,
      ],
      action: {
        label: paid_on ? "Not received" : "Mark received",
        change: () => save(jobId, id, { ...payment, paid_on: paid_on ? null : today() }),
      },
    };
  };
  const form = ({ row, onSaved, onClose }: FormProps<Payment>) => (
    <FormDialog
      title={row ? "Edit payment" : "Add a payment"}
      submitLabel="Save payment"
      onClose={onClose}
      onSubmit={async ({ label, number, amount, due_on, paid_on, stage_id }) =>
        onSaved(
          await save(jobId, row?.id, {
            label,
            number,
            cents: Math.round(Number(amount) * 100),
            due_on,
            paid_on: paid_on || null,
            stage_id: stage_id || null,
          }),
        )
      }
      fields={[
        { name: "label", label: "What it is for", value: row?.label, placeholder: "Deposit", required: true },
        { name: "amount", label: "Amount (CAD)", type: "number", value: row && String(row.cents / 100), required: true },
        { name: "number", label: "Invoice number", value: row?.number },
        { name: "due_on", label: "Due date", type: "date", value: row?.due_on, required: true },
        { name: "paid_on", label: "Received on", type: "date", value: row?.paid_on },
        {
          name: "stage_id",
          label: "Needed to finish the stage",
          type: "select",
          value: row?.stage_id,
          options: [{ value: "", label: "No stage" }, ...stages.map((stage) => ({ value: stage.id, label: stage.name }))],
        },
      ]}
    />
  );
  return (
    <PartPanel
      title="Payments"
      one="a payment"
      empty="No payment yet. The client sees the amounts and the dates, the partners never do."
      rows={payments}
      lineOf={lineOf}
      form={form}
      remove={(payment) => remove(jobId, payment.id)}
      onChange={onChange}
    />
  );
}
