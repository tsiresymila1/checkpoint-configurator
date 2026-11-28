import { lazy } from "react";

// three.js is large: it is read only when somebody opens a model (in the gallery or in the window).
export const LazyModelViewer = lazy(() => import("./model-viewer"));
