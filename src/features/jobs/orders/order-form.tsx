import { useEffect, useState } from "react";
import { api } from "@/api";
import FormDialog, { type FormValues } from "@/components/form-dialog";
import type { Field } from "@/components/form-field";
import { ORDER_STATUS, saveOrder } from "@/features/jobs/orders/order-api";
import type { FormProps } from "@/features/jobs/page/part-panel";
import type { Choice, JobFile, Order } from "@/features/jobs/types";

type Props = FormProps<Order> & { jobId: string; files: JobFile[] };

export default function OrderForm({ jobId, files, row, onSaved, onClose }: Props) {
  const [suppliers, setSuppliers] = useState<Choice[]>();
  useEffect(() => {
    api<Choice[]>(`/jobs/${jobId}/orders/suppliers`).then(setSuppliers, () => setSuppliers([]));
  }, [jobId]);

  async function save({ supplier_id, number, title, status }: FormValues, form: FormData) {
    const file_ids = form.getAll("files") as string[];
    onSaved(await saveOrder(jobId, row?.id, { supplier_id, number, title, status: status as Order["status"], file_ids }));
  }
  return (
    <FormDialog
      title={row ? "Edit order" : "Add an order"}
      description="The supplier sees the order and the files chosen here, and confirms the receipt."
      submitLabel="Save order"
      fields={suppliers && fields(suppliers, files, row)}
      onSubmit={save}
      onClose={onClose}
    />
  );
}

const fields = (suppliers: Choice[], files: JobFile[], order?: Order): Field[] => [
  {
    name: "supplier_id",
    label: "Supplier",
    type: "select",
    required: true,
    value: order?.supplier_id,
    options: [
      { value: "", label: suppliers.length ? "Choose a supplier" : "No supplier yet: invite one in Client accounts" },
      ...suppliers.map(({ id, name }) => ({ value: id, label: name })),
    ],
  },
  { name: "number", label: "Order number", value: order?.number, required: true },
  { name: "title", label: "What is ordered", value: order?.title },
  {
    name: "status",
    label: "Status",
    type: "select",
    value: order?.status,
    options: Object.entries(ORDER_STATUS).map(([value, label]) => ({ value, label })),
  },
  {
    name: "files",
    label: "Files for the supplier",
    type: "checks",
    values: order?.file_ids,
    options: files.map(({ id, name }) => ({ value: id, label: name })),
  },
];
