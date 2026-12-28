import { deleteOrder, ORDER_STATUS, saveOrder } from "@/features/jobs/orders/order-api";
import OrderForm from "@/features/jobs/orders/order-form";
import PartPanel from "@/features/jobs/page/part-panel";
import type { JobFile, Order } from "@/features/jobs/types";
import { showDate } from "@/lib/dates";

type Props = { jobId: string; orders: Order[]; files: JobFile[]; onChange: (orders: Order[]) => void };

/** The material orders. Each supplier only sees their own. */
export default function OrdersPanel({ jobId, orders, files, onChange }: Props) {
  const lineOf = ({ id, supplier_id, supplier, number, title, status, ordered_on, file_ids }: Order) => ({
    title: [number, title].filter(Boolean).join(", "),
    facts: [
      supplier,
      ORDER_STATUS[status],
      `Ordered ${showDate(ordered_on)}`,
      file_ids.length > 0 && `${file_ids.length} file${file_ids.length > 1 ? "s" : ""}`,
    ],
    action:
      status === "delivered"
        ? undefined
        : {
            label: "Mark delivered",
            change: () => saveOrder(jobId, id, { supplier_id, number, title, status: "delivered", file_ids }),
          },
  });
  return (
    <PartPanel
      title="Supplier orders"
      one="an order"
      empty="No order yet. The client never sees them."
      rows={orders}
      lineOf={lineOf}
      form={(props) => <OrderForm jobId={jobId} files={files} {...props} />}
      remove={(order) => deleteOrder(jobId, order.id)}
      onChange={onChange}
    />
  );
}
