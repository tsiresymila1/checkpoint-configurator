import { Building2, ExternalLink, MapPin, Phone, Route } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CrmRecord, Place } from "./geoview-types";
import { RecordVisits } from "./geoview-visit-views";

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

/** The panel for a place around the map (restaurant, hotel, warehouse...) from OpenStreetMap. */
export function GeoPlaceDetail({
  place,
  onClose,
}: {
  place: Place | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!place} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="geoview-detail">
        {place && (
          <>
            <DialogHeader>
              <span className="geoview-detail-kind">
                <MapPin size={14} /> {place.category}
              </span>
              <DialogTitle>{place.name}</DialogTitle>
              <DialogDescription className="geoview-detail-address">
                <MapPin size={14} />
                {place.address || "No address in OpenStreetMap"}
              </DialogDescription>
            </DialogHeader>
            <dl className="geoview-detail-grid">
              <Row label="Details" value={place.details} />
              <Row label="Opening hours" value={place.hours} />
              {place.phone && (
                <div className="geoview-detail-row">
                  <dt>Phone</dt>
                  <dd>
                    <a className="geoview-detail-link" href={`tel:${place.phone.replace(/[^\d+]/g, "")}`}>
                      <Phone size={13} /> {place.phone}
                    </a>
                  </dd>
                </div>
              )}
              {place.website && (
                <div className="geoview-detail-row">
                  <dt>Website</dt>
                  <dd>
                    <a className="geoview-detail-link" href={place.website} target="_blank" rel="noreferrer noopener">
                      {place.website.replace(/^https?:\/\//i, "").slice(0, 50)} <ExternalLink size={13} />
                    </a>
                  </dd>
                </div>
              )}
              <Row label="Coordinates" value={`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`} />
            </dl>
            <a className="geoview-detail-link" href={place.osm_url} target="_blank" rel="noreferrer">
              Open in OpenStreetMap <ExternalLink size={13} />
            </a>
            <p className="geoview-detail-note">From OpenStreetMap contributors: it can be incomplete or out of date.</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The place panel opened by a click on a map point, like the one Google Maps shows for a place. */
export function GeoDetail({
  selected,
  deals,
  routeKeys,
  onAddStop,
  onClose,
}: {
  selected: { record: CrmRecord; lat: number; lng: number; precision?: "address" | "area" } | null;
  deals: CrmRecord[];
  routeKeys: Set<string>;
  onAddStop: (record: CrmRecord, at: { lat: number; lng: number }) => void;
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
              <Row label="Location" value={selected.precision === "area" ? "Approximate: the street was not found, this is the area" : ""} />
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
            <RecordVisits
              record={{
                record_key: `${record.module}-${record.id}`,
                module: record.module,
                record_name: record.name,
                address: record.address,
                lat: selected.lat,
                lng: selected.lng,
              }}
            />
            <div className="geoview-detail-actions">
              <Button
                variant="outline"
                disabled={routeKeys.has(`${record.module}-${record.id}`)}
                onClick={() => onAddStop(record, { lat: selected.lat, lng: selected.lng })}
              >
                <Route size={15} />
                {routeKeys.has(`${record.module}-${record.id}`) ? "In the route" : "Add to route"}
              </Button>
              <a className="geoview-detail-link" href={osm} target="_blank" rel="noreferrer">
                Open in OpenStreetMap <ExternalLink size={13} />
              </a>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
