import { useLayoutEffect } from "react";
import "@/features/client-area/client-area.css";

/** Gives the page the look of the client portal, and gives CPG Studio its own look back afterwards. */
export function useClientLook() {
  useLayoutEffect(() => {
    document.documentElement.classList.add("client-area");
    return () => document.documentElement.classList.remove("client-area");
  }, []);
}
