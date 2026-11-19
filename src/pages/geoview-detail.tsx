import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Building2, ExternalLink, MapPin, Phone, Route } from "lucide-react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CrmRecord, Place, RecordDetail } from "./geoview-types";
import { RecordVisits } from "./geoview-visit-views";

const kinds = { Accounts: "Account", Deals: "Deal", Vendors: "Vendor / Partner" };
const same = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
/** An amount to show: nothing for an empty or zero amount (Zoho keeps 0 for "not priced yet"). */
const priced = (value?: string) => (value && Number(value) > 0 ? money(value) : "");
const money = (value: string) => {
  const n = Number(value);
  return Number.isFinite(n) && value.trim() !== ""
    ? new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 }).format(n)
    : value;
};
/** A date from Zoho ("2026-11-30" or with a time): shown as the calendar day, not moved by the time zone. */
const day = (value: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};
const web = (value: string) => (/^https?:\/\//i.test(value) ? value : `https://${value}`);
const phoneLink = (value: string) => (
  <a className="geoview-detail-link" href={`tel:${value.replace(/[^\d+]/g, "")}`}>
    <Phone size={13} /> {value}
  </a>
);
const siteLink = (value: string) => (
  <a className="geoview-detail-link" href={web(value)} target="_blank" rel="noreferrer noopener">
    {value.replace(/^https?:\/\//i, "").replace(/\/$/, "").slice(0, 50)} <ExternalLink size={13} />
  </a>
);

function Fact({ label, children }: { label: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <div className="geoview-detail-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** One more fact read from Zoho, formatted by its kind. */
function formatted(fact: RecordDetail["facts"][number]) {
  switch (fact.kind) {
    case "money":
      return money(fact.value);
    case "number":
      return Number(fact.value).toLocaleString("en-CA");
    case "percent":
      return `${fact.value}%`;
    case "date":
      return day(fact.value);
    case "link":
      return siteLink(fact.value);
    default:
      return fact.label === "Phone" ? phoneLink(fact.value) : fact.value;
  }
}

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
  accounts = [],
  routeKeys,
  onAddStop,
  onClose,
}: {
  selected: { record: CrmRecord; lat: number; lng: number; precision?: "address" | "area" } | null;
  deals: CrmRecord[];
  accounts?: CrmRecord[];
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
  const account =
    record?.module === "Deals"
      ? accounts.find(
          (a) => (record.account_id && a.id === record.account_id) || (record.account_name && same(a.name, record.account_name)),
        )
      : undefined;
  const total = related.reduce((sum, deal) => sum + (Number(deal.amount) || 0), 0);
  // More of the record (size, rating, description, project...) is read when the panel opens.
  const [more, setMore] = useState<{ key: string; detail: RecordDetail | null; error: string } | null>(null);
  const key = record ? `${record.module}-${record.id}` : "";
  useEffect(() => {
    if (!record) return;
    let live = true;
    setMore(null);
    void api<RecordDetail>(
      `/projects/sources/zoho/geoview/record?module=${record.module}&id=${encodeURIComponent(record.id)}`,
    )
      .then((detail) => live && setMore({ key, detail, error: "" }))
      .catch((e) => live && setMore({ key, detail: null, error: (e as Error).message }));
    return () => {
      live = false;
    };
  }, [key]);
  const extra = more?.key === key ? more : null;
  // What the list already gave is not shown twice.
  const facts = useMemo(
    () =>
      (extra?.detail?.facts ?? []).filter(
        (f) =>
          !(f.label === "Phone" && record?.phone) &&
          !(f.label === "Website" && record?.website) &&
          !(f.label === "Amount" && record?.amount) &&
          !(f.label === "Closing date" && record?.closing_date),
      ),
    [extra, record],
  );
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
              {record.module === "Deals" && (
                <>
                  <Row label="Deal number" value={record.deal_number} />
                  <Row label="Zoho project" value={extra?.detail?.project?.name ?? ""} />
                  <Row label="Stage" value={record.stage} />
                  <Row label="Pipeline" value={record.pipeline} />
                  <Row label="Amount" value={priced(record.amount)} />
                  <Row label="Closing date" value={record.closing_date ? day(record.closing_date) : ""} />
                  <Row label="Owner" value={record.owner} />
                </>
              )}
              <Row label="Industry" value={record.industry} />
              <Row label="Storage type" value={record.storage_type} />
              {record.module === "Accounts" && (
                <>
                  <Row label="Deals" value={record.deal_number} />
                  <Row label="Owner" value={record.owner} />
                </>
              )}
              {record.phone && <Fact label="Phone">{phoneLink(record.phone)}</Fact>}
              {record.website && <Fact label="Website">{siteLink(record.website)}</Fact>}
              {facts.map((fact) => (
                <Fact key={fact.label} label={fact.label}>
                  {fact.kind === "long" ? <span className="geoview-detail-long">{fact.value}</span> : formatted(fact)}
                </Fact>
              ))}
              <Row label="Location" value={selected.precision === "area" ? "Approximate: the street was not found, this is the area" : ""} />
              <Row label="Coordinates" value={`${selected.lat.toFixed(5)}, ${selected.lng.toFixed(5)}`} />
            </dl>
            {!extra && <p className="geoview-detail-note">Reading more from Zoho…</p>}
            {extra?.error && <p className="geoview-detail-note">More details could not be read: {extra.error}</p>}
            {record.module === "Deals" && (
              <section className="geoview-detail-deals" aria-label="Account of this deal">
                <h3>Account</h3>
                <ul>
                  <li>
                    <strong>{record.account_name || "No account"}</strong>
                    <span>
                      {account
                        ? [account.account_type, account.industry, account.owner && `Owner ${account.owner}`]
                            .filter(Boolean)
                            .join(" · ") || "No other detail in Zoho"
                        : "Not among the accounts loaded from Zoho."}
                    </span>
                    {account?.address && <span>{account.address}</span>}
                    {(account?.phone || account?.website) && (
                      <span className="geoview-detail-contact">
                        {account.phone && phoneLink(account.phone)}
                        {account.website && siteLink(account.website)}
                      </span>
                    )}
                  </li>
                </ul>
              </section>
            )}
            {record.module === "Accounts" && (
              <section className="geoview-detail-deals" aria-label="Deals of this account">
                <h3>
                  Deals{related.length ? ` (${related.length})` : ""}
                  {total > 0 && <small> · {money(String(total))} in total</small>}
                </h3>
                {related.length ? (
                  <ul>
                    {related.map((deal) => (
                      <li key={deal.id}>
                        <strong>{deal.deal_number ? `${deal.deal_number} · ` : ""}{deal.name}</strong>
                        <span>{[deal.pipeline, deal.stage, deal.owner].filter(Boolean).join(" · ")}</span>
                        {(priced(deal.amount) || deal.closing_date) && (
                          <span>
                            {[priced(deal.amount), deal.closing_date && `closing ${day(deal.closing_date)}`]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        )}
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
