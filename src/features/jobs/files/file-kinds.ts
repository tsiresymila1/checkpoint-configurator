/** The same list as `Category` in backend/features/jobs/files/schemas.py. */
export const CATEGORIES = [
  "As-built drawings",
  "Capacity signs",
  "Operation and maintenance manuals",
  "Spare parts lists",
  "Handover documentation",
  "Certifications",
  "3D models",
  "Videos",
  "Sketches",
  "Invoices",
  "Purchase orders",
  "Other documents",
];

/** The same list as `ACCEPTED` in backend/features/jobs/files/storage.py. */
export const ACCEPTED =
  ".pdf,.png,.jpg,.jpeg,.webp,.mp4,.webm,.mov,.xlsx,.xls,.docx,.pptx,.csv,.zip,.dwg,.dxf,.ifc,.step,.stp,.glb,.gltf,.obj,.stl,.fbx";

export function showSize(bytes: number) {
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  return `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;
}
