import type { User } from "@/features/auth/auth-provider";

/** Suppliers and subcontractors work for several clients. They never see a payment or the history of a site. */
export const isPartner = (user: User) => user.role === "supplier" || user.role === "subcontractor";

export const ROLE_NAMES: Record<string, string> = {
  client_admin: "Client administrator",
  client_user: "Client user",
  supplier: "Supplier",
  subcontractor: "Subcontractor",
  lite_user: "Wizard Lite user",
};

export const ROLE_RIGHTS: Record<string, string> = {
  client_admin: "All projects of your company and the access of your colleagues",
  client_user: "Only the projects opened to you",
  supplier: "Only the projects opened to you, with their drawings, 3D models and other documents",
  subcontractor: "Only the projects opened to you, with their drawings and other documents",
};
