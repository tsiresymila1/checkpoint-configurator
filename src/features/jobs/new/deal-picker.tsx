import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import type { Deal } from "@/features/jobs/new/deal-api";
import { useDeals } from "@/features/jobs/new/use-deals";

const label = (deal: Deal) => [deal.deal_number, deal.account_name, deal.name].filter(Boolean).join(" - ");

type Props = { deal?: Deal; onPick: (deal: Deal) => void };

/** Searches the deals in Zoho itself: only the first ones are loaded here. */
export default function DealPicker({ deal, onPick }: Props) {
  const { deals, more, loading, error, search, loadMore, retry } = useDeals();
  if (error)
    return (
      <div role="alert" className="grid justify-items-start gap-3 rounded-lg border border-input p-4 text-sm">
        <p>{error}</p>
        <Button type="button" variant="outline" size="sm" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  const first = loading && !deals.length;
  return (
    <div className="grid gap-1.5 text-sm font-medium">
      Zoho deal
      <Combobox
        aria-label="Zoho deal"
        value={deal?.id ?? ""}
        placeholder={first ? "Loading the deals from Zoho..." : "Choose a deal"}
        searchPlaceholder="Search a deal number, client or name"
        emptyText="No deal matches"
        searching={loading}
        onSearch={search}
        options={deals.map((item) => ({ value: item.id, label: label(item) }))}
        onValueChange={(id) => {
          const picked = deals.find((item) => item.id === id);
          if (picked) onPick(picked);
        }}
        footer={
          more && (
            <Button type="button" variant="outline" disabled={loading} onClick={loadMore}>
              Load more deals
            </Button>
          )
        }
      />
      {first && (
        <p role="status" className="flex items-center gap-2 font-normal text-muted-foreground">
          <Loader2 size={16} className="spin" aria-hidden /> The first time can take a few seconds.
        </p>
      )}
    </div>
  );
}
