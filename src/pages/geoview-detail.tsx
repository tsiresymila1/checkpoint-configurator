import { Building2, ExternalLink, MapPin } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CrmRecord } from "./geoview-types";

const kinds = { Accounts: "Account", Deals: "Deal", Vendors: "Vendor / Partner" };
const same = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

function Row({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="geoview-detail-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** The place panel opened by a click on a map point, like the one Google Maps shows for a place. */
export function GeoDetail({
  selected,
  deals,
  onClose,
}: {
  selected: { record: CrmRecord; lat: number; lng: number } | null;
  deals: CrmRecord[];
  onClose: () => void;
}) {
  const record = selected?.record;
  const related =
    record?.module === "Accounts"
      ? deals.filter(
          (deal) =>
            (deal.account_id && deal.account_id === record.id) ||
            (deal.account_name && same(deal.account_name, record.name)),
        )
      : [];
  const osm = selected
    ? `https://www.openstreetmap.org/?mlat=${selected.lat}&mlon=${selected.lng}#map=17/${selected.lat}/${selected.lng}`
    : "";
  return (
    <Dialog open={!!selected} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="geoview-detail">
        {record && selected && (
          <>
            <DialogHeader>
              <span className="geoview-detail-kind">
                <Building2 size={14} /> {kinds[record.module]}
                {record.account_type && ` · ${record.account_type}`}
              </span>
              <DialogTitle>{record.name}</DialogTitle>
              <DialogDescription className="geoview-detail-address">
                <MapPin size={14} />
                {record.address || "No address in Zoho"}
              </DialogDescription>
            </DialogHeader>
            <dl className="geoview-detail-grid">
              <Row label="Industry" value={record.industry} />
              <Row label="Storage type" value={record.storage_type} />
              <Row label="Account" value={record.module === "Deals" ? record.account_name : ""} />
              <Row label="Deal number" value={record.deal_number} />
              <Row label="Pipeline" value={record.pipeline} />
              <Row label="Stage" value={record.stage} />
              <Row label="Owner" value={record.owner} />
              <Row label="Coordinates" value={`${selected.lat.toFixed(5)}, ${selected.lng.toFixed(5)}`} />
            </dl>
            {record.module === "Accounts" && (
              <section className="geoview-detail-deals" aria-label="Deals of this account">
                <h3>Deals{related.length ? ` (${related.length})` : ""}</h3>
                {related.length ? (
                  <ul>
                    {related.map((deal) => (
                      <li key={deal.id}>
                        <strong>{deal.deal_number ? `${deal.deal_number} · ` : ""}{deal.name}</strong>
                        <span>{[deal.pipeline, deal.stage, deal.owner].filter(Boolean).join(" · ")}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No deal found among the latest deals loaded from Zoho.</p>
                )}
              </section>
            )}
            <a className="geoview-detail-link" href={osm} target="_blank" rel="noreferrer">
              Open in OpenStreetMap <ExternalLink size={13} />
            </a>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
