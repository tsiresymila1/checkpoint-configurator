export type Key = "length" | "width" | "height" | "target" | "aisle" | "levels";
export type Requirement = {
  key: Key;
  value: number | null;
  source: string;
  page: number | null;
  evidence: string;
  confirmed: boolean;
};
export type Document = {
  id: string;
  name: string;
  kind: string;
  status: string;
  detail: string;
  bytes: number;
};
export type ZohoReference = {
  id: string;
  name: string;
  url?: string | null;
  is_folder?: boolean;
};
export type ZohoDeal = {
  id: string;
  name: string | null;
  number: string | null;
  pipeline: string | null;
  stage: string | null;
  account: string | null;
  owner: string | null;
};
export type ClientDataFile = {
  id: string;
  name: string;
  folder: string;
  ext: string;
};
export type ClientData = {
  status:
    | "found"
    | "no_client_data"
    | "project_missing"
    | "pipeline_missing"
    | "ambiguous"
    | "no_pipeline";
  message: string;
  pipeline?: string | null;
  path?: string[];
  folders: { id: string; path: string }[];
  files: ClientDataFile[];
  truncated?: boolean;
  scanned_at: number;
};
export type ZohoLink = {
  connection_id: string;
  /** Empty for a project made from a CRM deal (only the links made from a Zoho Projects project have them). */
  portal_id: string;
  project_id: string;
  deal_id?: string;
  name: string;
  url?: string | null;
  crm_deals: ZohoReference[];
  workdrive_folders: ZohoReference[];
  deal?: ZohoDeal | null;
  client_data?: ClientData | null;
  issues: string[];
  fetched_at: number;
};
export type ZohoSelection = { deal_id: string };
export type Project = {
  zoho_link?: ZohoLink | null;
  id: string;
  name: string;
  brief: string;
  requirements: Requirement[];
  documents: Document[];
  owner_id: string | null;
  members: { id: string; name: string; email: string }[];
  tool_settings: Record<string, any>;
  revision: number;
};
export type Layout = {
  capacity: number;
  rows: number;
  bays: number;
  placements: { x: number; z: number; width: number; length: number }[];
  rack_height: number;
  target_met: boolean;
  warnings: string[];
  assumptions: string[];
};
export type Health = {
  ai_configured: boolean;
  model: string;
  requests: number;
  request_limit: number;
  input_tokens: number;
  output_tokens: number;
};
export const fields: {
  key: Key;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
}[] = [
  {
    key: "length",
    label: "Building length",
    unit: "m",
    min: 1,
    max: 300,
    step: 0.1,
  },
  {
    key: "width",
    label: "Building width",
    unit: "m",
    min: 1,
    max: 200,
    step: 0.1,
  },
  {
    key: "height",
    label: "Clear height",
    unit: "m",
    min: 1,
    max: 30,
    step: 0.1,
  },
  {
    key: "target",
    label: "Pallet capacity",
    unit: "pallets",
    min: 1,
    max: 100000,
    step: 1,
  },
  { key: "aisle", label: "Aisle width", unit: "m", min: 1, max: 10, step: 0.1 },
  {
    key: "levels",
    label: "Storage levels",
    unit: "levels",
    min: 1,
    max: 12,
    step: 1,
  },
];
export const blank = (): Requirement[] =>
  fields.map((f) => ({
    key: f.key,
    value: null,
    source: "Manual entry",
    page: null,
    evidence: "",
    confirmed: false,
  }));
