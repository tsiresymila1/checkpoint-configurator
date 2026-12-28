import { api, json } from "@/api";

export type Client = { id: string; name: string; city: string };

export const listClients = () => api<Client[]>("/clients");
export const createClient = (client: { name: string; city: string }) => api<Client>("/clients", json(client));
