import { useState } from "react";
import FormDialog from "@/components/form-dialog";
import { createJob } from "@/features/jobs/job-api";
import { useJobFields, type JobStart } from "@/features/jobs/job-fields";
import type { Deal } from "@/features/jobs/new/deal-api";
import DealPicker from "@/features/jobs/new/deal-picker";
import SourceChoice, { type Source } from "@/features/jobs/new/source-choice";
import type { Job } from "@/features/jobs/types";

type Props = { onSaved: (job: Job) => void; onClose: () => void };

const startOf = (deal: Deal): JobStart => ({
  deal: deal.deal_number,
  name: deal.name,
  new_client: deal.account_name,
});

/** A new project, loaded from a deal of Zoho or typed by hand. */
export default function NewJobForm({ onSaved, onClose }: Props) {
  const [source, setSource] = useState<Source>("zoho");
  const [deal, setDeal] = useState<Deal>();
  const { fields, forgetClient, toInput } = useJobFields(deal ? startOf(deal) : {});
  const waiting = source === "zoho" && !deal;

  function choose(next: Source) {
    setSource(next);
    load(undefined);
  }
  function load(next?: Deal) {
    setDeal(next);
    forgetClient();
  }

  return (
    <FormDialog
      wide
      title="New project"
      fields={waiting ? [] : fields}
      fieldsKey={deal?.id ?? source}
      submitLabel="Create project"
      onSubmit={async (values) => onSaved(await createJob({ ...toInput(values), crm_id: deal?.id }))}
      onClose={onClose}
    >
      <SourceChoice source={source} onChange={choose} />
      {source === "zoho" && <DealPicker deal={deal} onPick={load} />}
    </FormDialog>
  );
}
