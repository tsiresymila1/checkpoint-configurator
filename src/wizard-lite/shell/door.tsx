import type { ReactNode } from "react";
import "../lite.css";
import FloorArt from "./floor-art";

export const Brand = () => (
  <span className="wl-brand"><img src="/brand/cpg-symbol-white.png" alt="" width={34} height={26} /><span>Warehouse Wizard <b>Lite</b></span></span>
);

/** What is seen before the sign-in: what the application is, and a form. */
export default function Door({ children }: { children: ReactNode }) {
  return (
    <div className="wl-door">
      <aside><Brand /><FloorArt /><p>From a floor area to a warehouse you can walk through.</p></aside>
      <main>{children}</main>
    </div>
  );
}
