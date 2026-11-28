import { Link } from "react-router";
import { AlertTriangle, CheckCircle2, ExternalLink } from "lucide-react";
import { CatalogImage } from "./catalog-image";
import { formatFeet, formatSqFt } from "./units";
import { fitWord, LAYERS, LEVEL_NAME, type Concept, type Layer, type Result, type Scored } from "./fit/engine";

export type TemplateMeta = { slug: string; cover: string; status: "draft" | "published" };

const fmt = (n: number) => Number(n).toLocaleString("en-CA");
const tone = (score: number) => (score >= 70 ? "hi" : score >= 50 ? "md" : "lo");
const LAYER_ORDER: Layer[] = ["pallet", "case", "each"];

/** "5 levels · ≈ 6,674 sq ft storage area · 3 reach trucks" (pallet storage), or "4 pickers @ 350 lines/hr". */
function sizingText(x: Scored, layer: Layer): string {
  const s = x.sizing;
  const resource = x.template.fit.resource;
  if (layer === "pallet") return `${s.levels} levels · ≈${formatSqFt(s.footprint ?? 0)} storage area · ${s.resN} ${resource}`;
  return `${s.resN} ${resource} @ ${fmt(s.demand)} ${LAYERS[layer].unit}`;
}

function Thumb({ cover, name }: { cover?: string; name: string }) {
  return <span className="catalog-find-thumb">{cover ? <CatalogImage fileId={cover} alt={name} /> : <small>No photo</small>}</span>;
}

function Name({ x, meta, draft }: { x: Scored; meta?: TemplateMeta; draft: boolean }) {
  return (
    <>
      {meta ? (
        <Link to={`/solution-browser/p/${meta.slug}`} className="catalog-find-name">
          {x.template.name} <ExternalLink size={12} />
        </Link>
      ) : (
        <strong>{x.template.name}</strong>
      )}
      <span className={`catalog-find-level is-${x.template.fit.level}`}>{LEVEL_NAME[x.template.fit.level]}</span>
      {draft && <span className="catalog-find-draft">Draft</span>}
    </>
  );
}

/** The figures of the operation once growth is applied: what the templates are measured against. */
export function Kpis({ result, answers }: { result: Result; answers: Record<string, any> }) {
  const d = result.d;
  const cards: [string, string, string][] = [];
  if (answers.hPallet) {
    cards.push(["Pallets per SKU", d.ppSku.toFixed(1), d.ppSku <= 3 ? "selectivity-driven" : d.ppSku < 8 ? "medium-depth lanes" : "deep-lane / dense"]);
    cards.push(["Design positions", fmt(d.pPosD), `+${answers.growth}% growth`]);
    cards.push(["Peak pallet moves", `${fmt(d.pMoves)}/hr`, "in + out, with growth"]);
  }
  if (answers.hCase || answers.hTote) cards.push(["Case / tote lines", `${fmt(d.cLines)}/hr`, "design peak"]);
  if (answers.hEach) cards.push(["Each lines", `${fmt(d.eLines)}/hr`, "design peak"]);
  cards.push(["Clear height", formatFeet(d.H), d.H >= 20 ? "tall: AS/RS territory" : d.H >= 12 ? "medium-high" : d.H >= 8 ? "standard" : "low"]);
  cards.push(["Automation ceiling", LEVEL_NAME[d.appetite], `CAPEX ${["Low", "Medium", "High"][d.budget]}`]);
  return (
    <div className="catalog-find-kpis">
      {cards.map(([label, value, sub]) => (
        <div key={label} className="catalog-find-kpi">
          <small>{label}</small>
          <strong>{value}</strong>
          <span>{sub}</span>
        </div>
      ))}
    </div>
  );
}

function ConceptCard({ concept, best, metas, drafts }: { concept: Concept; best: boolean; metas: Record<string, TemplateMeta>; drafts: Set<string> }) {
  return (
    <article className={`catalog-find-concept ${best ? "is-best" : ""}`}>
      <header>
        <div>
          <h3>{concept.name}</h3>
          <p>{concept.sub}</p>
        </div>
        {best && <span className="catalog-find-pill">Recommended</span>}
      </header>
      <p className="catalog-find-avg">
        <span className={`catalog-find-score is-${tone(concept.avg)}`}>{concept.avg}</span> average fit · {fitWord(concept.avg)}
      </p>
      {LAYER_ORDER.filter((l) => l in concept.picks).map((layer) => {
        const pick = concept.picks[layer];
        return (
          <div key={layer} className="catalog-find-layer">
            <small>{LAYERS[layer].name}</small>
            {pick ? (
              <div className="catalog-find-pick">
                <Thumb cover={metas[pick.template.id]?.cover} name={pick.template.name} />
                <div>
                  <p>
                    <Name x={pick} meta={metas[pick.template.id]} draft={drafts.has(pick.template.id)} />
                    <span className={`catalog-find-score is-${tone(pick.score)}`}>{pick.score}</span>
                  </p>
                  <span className="catalog-find-size">{sizingText(pick, layer)}</span>
                </div>
              </div>
            ) : (
              <p className="catalog-find-none">
                No template passes the filters. Relax the automation ceiling or the CAPEX tier, or check the answers.
              </p>
            )}
          </div>
        );
      })}
      {concept.watch.length ? (
        <div className="catalog-find-watch">
          <strong>
            <AlertTriangle size={13} /> Watch-outs
          </strong>
          {concept.watch.slice(0, 4).map((w) => (
            <p key={w}>• {w}</p>
          ))}
        </div>
      ) : (
        <div className="catalog-find-fine">
          <CheckCircle2 size={13} /> No major penalties triggered.
        </div>
      )}
    </article>
  );
}

/** The recommended concept first, then the other levels of automation, and the runners-up of each layer. */
export function Recommended({ result, metas, drafts }: { result: Result; metas: Record<string, TemplateMeta>; drafts: Set<string> }) {
  if (!Object.keys(result.layers).length)
    return <p className="catalog-find-empty">Tick at least one unit load (pallets, cases, totes or units) to start.</p>;
  if (!result.concepts.length)
    return <p className="catalog-find-empty">No concept can be built with these answers. Relax the automation ceiling or the CAPEX tier.</p>;
  return (
    <>
      <p className="catalog-find-how">
        <strong>How to read this:</strong> each concept combines one template per active layer. The best-fit concept takes the top scorer of each layer;
        the others show the best option at each automation level, so conventional, mechanized and automated compare. Sizing is indicative.
      </p>
      <div className="catalog-find-concepts">
        {result.concepts.map((c, i) => (
          <ConceptCard key={c.key} concept={c} best={i === 0} metas={metas} drafts={drafts} />
        ))}
      </div>
      <h3 className="catalog-find-section">Alternatives worth discussing</h3>
      <div className="catalog-find-alts">
        {LAYER_ORDER.filter((l) => result.layers[l]).map((layer) => {
          const alts = result.layers[layer]!.filter((x) => !x.excluded.length).slice(0, 3);
          return (
            <div key={layer}>
              <strong>{LAYERS[layer].name}</strong>
              {alts.length ? (
                alts.map((a) => (
                  <p key={a.template.id}>
                    {a.template.name} <span className="catalog-find-alt-score">({a.score})</span>
                  </p>
                ))
              ) : (
                <p>—</p>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Every template of each layer, best first: its score and why, or why it is left out. */
export function Ranking({ result, metas, drafts }: { result: Result; metas: Record<string, TemplateMeta>; drafts: Set<string> }) {
  if (!Object.keys(result.layers).length) return <p className="catalog-find-empty">No active layer.</p>;
  return (
    <>
      {LAYER_ORDER.filter((l) => result.layers[l]).map((layer) => {
        const list = result.layers[layer]!;
        const passing = list.filter((x) => !x.excluded.length).length;
        return (
          <section key={layer} className="catalog-find-rank" aria-label={LAYERS[layer].name}>
            <header>
              <h3>{LAYERS[layer].name}</h3>
              <span>
                {passing} of {list.length} pass the filters
              </span>
            </header>
            {list.map((x) => {
              const out = x.excluded.length > 0;
              return (
                <div key={x.template.id} className={`catalog-find-row ${out ? "is-out" : ""}`}>
                  <Thumb cover={metas[x.template.id]?.cover} name={x.template.name} />
                  <div className="catalog-find-row-name">
                    <p>
                      <Name x={x} meta={metas[x.template.id]} draft={drafts.has(x.template.id)} />
                    </p>
                    {x.template.blurb && <small>{x.template.blurb}</small>}
                  </div>
                  <div className="catalog-find-row-score">
                    {out ? (
                      <span className="catalog-find-excluded">EXCLUDED</span>
                    ) : (
                      <>
                        <span className={`catalog-find-score is-${tone(x.score)}`}>{x.score}</span> <small>{fitWord(x.score)}</small>
                        <span className="catalog-find-bar">
                          <i className={`is-${tone(x.score)}`} style={{ width: `${x.score}%` }} />
                        </span>
                      </>
                    )}
                  </div>
                  <div className="catalog-find-why">
                    {out ? (
                      x.excluded.map((e) => (
                        <p key={e.label}>
                          <b className="is-minus">✕</b> {e.label}
                          {e.why ? ` — ${e.why}` : ""}
                        </p>
                      ))
                    ) : (
                      <>
                        {x.hits.length ? (
                          [...x.hits]
                            .sort((a, b) => b.points - a.points)
                            .map((h) => (
                              <p key={h.label}>
                                <b className={h.points > 0 ? "is-plus" : "is-minus"}>
                                  {h.points > 0 ? "+" : ""}
                                  {h.points}
                                </b>{" "}
                                {h.label} — {h.why}
                              </p>
                            ))
                        ) : (
                          <p>No rule triggered — base score 40.</p>
                        )}
                        <p className="catalog-find-sizing">Sizing: {sizingText(x, layer)}</p>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
    </>
  );
}
