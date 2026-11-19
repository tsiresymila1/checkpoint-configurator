export type Module = "Accounts" | "Deals" | "Vendors";
export type CrmRecord = {
  id: string;
  module: Module;
  name: string;
  address: string;
  city: string;
  state: string;
  country: string;
  industry: string;
  storage_type: string;
  account_id: string;
  account_name: string;
  deal_number: string;
  stage: string;
  owner: string;
  pipeline: string;
  account_type: string;
  phone?: string;
  website?: string;
  amount?: string;
  closing_date?: string;
};

/** More of one record, read when its panel opens. */
export type RecordDetail = {
  facts: { label: string; value: string; kind: "" | "link" | "number" | "money" | "percent" | "date" | "long" }[];
  project: { number: string; name: string } | null;
};

/** A place around the map (restaurant, hotel, warehouse...) from OpenStreetMap. */
export type Place = {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  address: string;
  phone: string;
  website: string;
  hours: string;
  details: string;
  osm_url: string;
};
