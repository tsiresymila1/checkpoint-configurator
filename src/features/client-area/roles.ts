import type { User } from "@/features/auth/auth-provider";

/** Suppliers and subcontractors: they work on the project of a client, they are not the client. */
export const isPartner = (user: User) => user.role === "supplier" || user.role === "subcontractor";
