import type { Stop } from "./tour";

export const HOME: Stop[] = [
  { target: '[data-tour="new"]', title: "Start here", text: "A project is one building to study. Only its name is needed, and you can type what you already know in one sentence." },
  { target: '[data-tour="example"]', title: "Or look at an example", text: "It opens a project already filled in. Change anything in it: it is yours." },
  { target: '.wl-side a[href="/wizard-lite/guide"]', title: "What to ask the customer", text: "One page to print, with the questions to ask and what each answer is for." },
];

export const PROJECT: Stop[] = [
  { target: ".study-steps", title: "Seven steps, in any order", text: "From the building to the result. A check means the step is filled in. You can leave empty what you do not know." },
  { target: ".wl-floating-dialog", title: "The questions of the step", text: "The drawing follows each answer. Drag this window by its title to move it, or close it to see the whole building." },
  { target: '.wl-subtabs [role="tab"]:nth-child(3)', title: "You have a plan?", text: "Import the PDF here. The AI reads it, draws the building with its columns, docks and rooms, then checks its work against the plan." },
  { target: ".study-toolbar", title: "Plan or 3D", text: "See the building from above, walk inside it, or go back to the 2D plan to move things exactly." },
  { target: ".wl-ask", title: "Or just say it", text: "Type a change in your own words, such as: 10 dock doors, 32 ft clear. It is shown to you before it is applied." },
  { target: ".wl-live-verdict", title: "Does it fit?", text: "The answer is always here, and follows every change. Click it to know why." },
  { target: ".wl-send", title: "When you are ready", text: "Checkpoint receives the study only when you send it. Until then it is saved in your account, by itself." },
];

/** The first time a step is opened: the one thing to do there. */
export const STEP: Record<string, Stop> = {
  operation: { target: ".wl-panel-scroll .study-fields", title: "What happens in the building", text: "The positions wanted and the dock doors matter the most. With the pallets in and out a day, the trucks are counted too." },
  zoning: { target: ".wl-panel-scroll button", title: "Let it propose the areas", text: "Offices, staging and technical rooms are placed for you. Then drag an area on the drawing to move it, or its corner to resize it." },
  products: { target: ".wl-panel-scroll textarea", title: "Describe the pallet in one sentence", text: "For example: 40 x 48 pallets, 60 in high, 2,000 lb, 3,000 positions. The racking appears once the pallets are known." },
  storage: { target: ".wl-options", title: "Compare the ways of storing", text: "Each one says how many positions it gives. Choose one to see it drawn. Columns in red stand in the racks and cost positions." },
  budget: { target: ".wl-panel-scroll", title: "A first range, not a quote", text: "A line marked Not priced is not in the total. You can add your own costs under it." },
  result: { target: ".wl-pdf", title: "Take it to the customer", text: "The report has the verdict, the plan, the elevation and the budget. What is left to confirm is listed under it." },
};

/** Every bubble there is, by the name it is kept under. */
export const ALL = ["home", "project", ...Object.keys(STEP)];
