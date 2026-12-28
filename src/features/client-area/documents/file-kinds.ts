import type { MyFile } from "@/features/client-area/client-api";

export const isVideo = (file: MyFile) => file.category === "Videos";
export const isModel3d = (file: MyFile) => file.category === "3D models";
export const isDocument = (file: MyFile) => !isVideo(file);

/** How a file is shown in its window. `other` can only be downloaded. */
export function viewerOf(name: string): "pdf" | "picture" | "model" | "video" | "other" {
  if (/\.pdf$/i.test(name)) return "pdf";
  if (/\.(png|jpe?g|webp)$/i.test(name)) return "picture";
  if (/\.(glb|gltf|obj|stl|fbx)$/i.test(name)) return "model";
  return /\.(mp4|webm)$/i.test(name) ? "video" : "other";
}

/** On these, the spot of a problem can be marked. */
export const isDrawing = (file: MyFile) =>
  (file.category === "As-built drawings" || file.category === "Sketches") && ["pdf", "picture"].includes(viewerOf(file.name));
