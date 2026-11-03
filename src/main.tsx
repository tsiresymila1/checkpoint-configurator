import { applyTheme } from "./lib/theme";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./workspace.css";
import "./theme.css";

applyTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () =>
  applyTheme(),
);
window.addEventListener("storage", (event) => {
  if (event.key === "checkpoint.theme" || event.key === null) applyTheme();
});
const scrollTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
document.addEventListener(
  "scroll",
  (event) => {
    const target =
      event.target === document ? document.documentElement : event.target;
    if (!(target instanceof Element)) return;
    target.classList.add("is-scrolling");
    clearTimeout(scrollTimers.get(target));
    scrollTimers.set(
      target,
      setTimeout(() => target.classList.remove("is-scrolling"), 800),
    );
  },
  true,
);

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
