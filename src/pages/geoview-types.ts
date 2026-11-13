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
};
