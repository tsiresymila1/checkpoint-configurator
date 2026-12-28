const format = new Intl.DateTimeFormat("en-CA", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "2026-12-28" as "Dec. 28, 2026". The day is never moved by the time zone of the browser. */
export const showDate = (day: string) => format.format(new Date(`${day}T00:00:00Z`));

/** Today where the person is, as "2026-12-28". */
export const today = () => new Date().toLocaleDateString("sv-SE");
