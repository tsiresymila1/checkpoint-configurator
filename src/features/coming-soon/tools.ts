import { Calculator, FlaskConical, LayoutGrid, Truck, type LucideIcon } from "lucide-react";

/** Tools announced in the sidebar whose page is not built yet: each opens a "coming soon" page. */
export type SoonTool = { path: string; label: string; icon: LucideIcon; blurb: string };

export const SOON_TOOLS: SoonTool[] = [
  {
    path: "/solution-browser",
    label: "Solution Browser",
    icon: LayoutGrid,
    blurb: "Browse the storage and automation solutions of CPG and compare them for a project.",
  },
  {
    path: "/innovation-lab",
    label: "CPG Innovation Lab",
    icon: FlaskConical,
    blurb: "A space to explore the new ideas and prototypes of CPG.",
  },
  {
    path: "/truck-loader",
    label: "Truck Loader",
    icon: Truck,
    blurb: "Plan how pallets and cartons load into a truck or a container.",
  },
  {
    path: "/engineering-calculator",
    label: "Engineering Calculator",
    icon: Calculator,
    blurb: "Engineering calculations for racking and storage design.",
  },
];

export const soonTool = (pathname: string) => SOON_TOOLS.find((t) => t.path === pathname);
