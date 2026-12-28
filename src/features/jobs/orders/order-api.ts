import { partApi } from "@/features/jobs/page/part-api";
import type { Order } from "@/features/jobs/types";

type OrderInput = Omit<Order, "id" | "job_id" | "supplier" | "ordered_on">;

export const { save: saveOrder, remove: deleteOrder } = partApi<Order, OrderInput>("orders");
export const ORDER_STATUS: Record<Order["status"], string> = {
  sent: "Waiting for the supplier",
  confirmed: "Confirmed by the supplier",
  delivered: "Delivered",
};
