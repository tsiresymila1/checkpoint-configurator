import type { MyJob, MyStage } from "@/features/client-area/client-api";
import type { Payment } from "@/features/jobs/types";

export const isRunning = (job: MyJob) => !job.delivered_on;

/** What is written under the name of a project. */
export const placeOf = (job: MyJob) => [job.city, job.deal].filter(Boolean).join(" · ");

/** The payments not received yet that this stage waits for. */
export const heldBy = (stage: MyStage, payments: Payment[]) =>
  stage.done_on ? [] : payments.filter((payment) => payment.stage_id === stage.id && !payment.paid_on);
