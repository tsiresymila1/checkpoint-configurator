import DAYS from "../../backend/features/lite/keeping.json";

const years = (days: number) => { const n = Math.round(days / 365); return n === 1 ? "1 year" : `${n} years`; };
/** What is kept, who reads it and for how long: said before the first save, and in My account. */
export const KEEPING = {
  short: `Saved in your account; Checkpoint reads it only when you send it. Deleted after ${years(DAYS.idle_days)} without being opened, with an email ${DAYS.notice_days} days before.`,
  lines: [
    "Your projects, with the names and addresses you type. Only you can read them. Checkpoint reads a copy of those you send, to answer you.",
    `A project nobody opens for ${years(DAYS.idle_days)} is deleted, or ${years(DAYS.sent_days)} after it was sent when that is later. You receive an email ${DAYS.notice_days} days before; opening the project keeps it.`,
    "A plan you import is read by an AI model and is not kept: only the figures and the drawing made from it stay in your project.",
    `A problem you report is kept ${years(DAYS.problem_days)}, with your name and email.`,
    "You can delete a project at any time in My projects. To delete your account, ask your Checkpoint contact.",
  ],
};
