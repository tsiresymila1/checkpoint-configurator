// @ts-nocheck
/** The bill of materials of a bay (also sets the estimated weight of steel on the model). */
import { BEAM_T, BEAMS, BRACE_PAT, CONNECTORS, ENNAT_H, GUARDS, ORGS, SAFETY } from "./catalog.ts";
import { SLOT_SYSTEMS } from "./compatibility.ts";
import { braceLayout, organizerRows, plateDims } from "./geometry.ts";

export function buildBOM(S, D) {
  const rows = [],
    // kind: nothing for what is ordered; "component" for what comes with the row ordered above; "work" for shop work
    add = (sec, item, qty, spec, kind) => {
      if (qty > 0) rows.push(kind ? { sec, item, qty, spec, kind } : { sec, item, qty, spec });
    };
  const R = D.rows,
    bays = S.bays,
    F = D.frames,
    posts = F * 2,
    H = Math.max(...D.frameHeights);
  const gauge = typeof S.gauge === "number" ? S.gauge + '" wall' : S.gauge + " ga";
  const section = S.postType === "roll" ? `Roll-form ${D.sx}"×${D.sz}" · ${gauge}` : `Structural ${S.profile === "custom" ? "channel" : S.profile + " channel"} ${D.sx}"×${D.sz}"`;
  const postTxt = `${section} · ${SLOT_SYSTEMS[S.slot].label}`;
  // The two frames at the ends of the bays drawn, and between them the frames neighbouring bays share.
  const between = S.bayType === "left" || S.bayType === "right" ? D.Hmid : D.H;
  const frameHeights = [...D.frameHeights, ...Array(Math.max(0, bays - 1)).fill(between)];
  // One type per frame height: A, B… with its posts and braces.
  const heights = [...new Set(frameHeights)].sort((a, b) => a - b);
  let braceLength = 0,
    postLength = 0;
  heights.forEach((height, i) => {
    const frames = frameHeights.filter((h) => h === height).length * R;
    const bl = braceLayout(height, D.gap, S.brace, S.panel);
    const h = bl.hs.length * frames,
      d = bl.ds.length * frames,
      diagL = Math.hypot(D.gap, bl.ph);
    const sec = heights.length > 1 ? `Upright frames – type ${"AB"[i]} (${height}")` : "Upright frames";
    add(sec, `Upright frame assemblies (${S.braceConn === "welded" ? "welded" : "bolted"})`, frames, `${height}" H × ${D.Dp}" D · ${BRACE_PAT.find((b) => b[0] === S.brace)[1]}`);
    add(sec, "Posts", frames * 2, `${height}" long · ${postTxt}`, "component");
    add(sec, "Horizontal braces", h, `${D.gap.toFixed(1)}" · ${D.bsec.l}`, "component");
    add(sec, "Diagonal braces", d, `${diagL.toFixed(1)}" · ${D.bsec.l}`, "component");
    if (S.braceConn === "bolted") add(sec, "Brace bolts + nuts", (h + d) * 2, '3/8" Gr.5 × 1" hex bolt, nut & washer (1 per brace end)', "component");
    else add(sec, "Shop weld joints", (h + d) * 2, "Brace-to-post welds (2 per brace)", "work");
    braceLength += h * D.gap + d * diagL;
    postLength += frames * 2 * height;
  });
  const pd = plateDims(S, D);
  add(
    "Base plates & anchoring",
    `Base plates – ${D.plate.l}`,
    posts,
    `${pd.x}" × ${pd.z}" × ${pd.t}" plate`,
  );
  add(
    "Base plates & anchoring",
    "Anchor bolts",
    posts * pd.n,
    `${D.anchor.l} · embed ${D.anchor.emb} (default)`,
  );
  add(
    "Base plates & anchoring",
    "Shims",
    posts * S.shims,
    '1/16" steel shim (per base plate: ' + S.shims + ")",
  );
  const beams = bays * D.B * 2 * R;
  const bsz = `${D.beamSize}" ${BEAMS.find((b) => b[0] === D.bType)[1]}`;
  add(
    "Beams & connectors",
    `Beams`,
    beams,
    `${bsz} × ${D.beamLen}" (c/c of posts)`,
  );
  const conn = CONNECTORS.find((c) => c[0] === S.connector)[1];
  add(
    "Beams & connectors",
    "Beam end connectors",
    beams * 2,
    `${conn}, welded to the beam${D.hybrid ? " (hybrid: connector of the post, beam of the other family)" : ""}`,
    "component",
  );
  if (S.postType === "struct") add("Beams & connectors", "Beam connection bolts + nuts", beams * 2 * 2, "2 per connector plate");
  else add("Beams & connectors", SAFETY.find((x) => x[0] === S.safety)[1], beams * 2, "1 per connector");

  let wire = 0,
    bars = 0,
    orgK = 0;
  const np = D.deckN;
  for (let i = 1; i <= D.B; i++) {
    const l = D.lv[i];
    if (l.deck === "wire") wire += bays * R * np;
    if (l.deck === "bars") bars += bays * R * D.n * 2;
  }
  add(
    "Decking & accessories",
    "Wire mesh deck panels",
    wire,
    `${D.deckDepth}" D × ${D.deckW}" W (${np} per bay-level), ${S.deckMount === "inside" ? "drop-in (lip inside the beam)" : "waterfall (lip over the outside of the beam)"} · galvanized`,
  );
  add(
    "Decking & accessories",
    "Safety bars",
    bars,
    `${(D.Dp - D.sz + 2).toFixed(1)}" long, ${S.barStyle === "instep" ? "in-step" : S.barStyle === "bolted" ? "bolted to the beam" : "universal, over the beam"} (2 per pallet position)`,
  );
  if (D.lv[0].org) orgK += bays * R; // hangs from the first beam, on the floor level
  add(
    "Decking & accessories",
    ORGS.find((o) => o[0] === S.organizer)[1],
    orgK,
    `1 per bay-level · ${S.orgCols === "auto" ? "auto" : S.orgCols} columns × ${D.lv[0].org ? organizerRows(S, D) : 0} rows of ${S.orgBinH}" bins, ${S.orgColor} fabric, on rails and trolleys`,
  );
  if (D.b2b) {
    const per = H <= 192 ? 2 : H <= 288 ? 3 : 4;
    add(
      "Row & aisle accessories",
      "Row spacers (back-to-back)",
      (bays + 1) * per,
      `${D.flue}" flue · ${per} per frame position`,
    );
  }
  if (D.tie) {
    add(
      "Row & aisle accessories",
      "Cross-aisle overhead ties",
      bays + 1,
      `${S.aisle}" aisle · 1 per frame position`,
    );
    add(
      "Row & aisle accessories",
      "Tie bolts + nuts",
      (bays + 1) * 4,
      '1/2" Gr.5',
    );
  }
  if (S.guard !== "none") {
    const fr = 1,
      pp = S.guardWhere === "both" ? 2 : 1;
    add(
      "Post protection",
      S.guard === "ennat" ? `ENNAT Rack Protector ${D.guardModel.id}` : GUARDS.find((g) => g[0] === S.guard)[1],
      fr * pp * R,
      S.guard === "ennat"
        ? `${ENNAT_H}" high, ${D.guardModel.w}" wide, for ${D.guardModel.upright}" uprights, 6,000 lb reference impact; wrap-around band or #12-14 self-drilling screws`
        : `${S.guardH}" high`,
    );
  }
  const tPost = D.postThickness,
    perim = 2 * (D.sx + D.sz);
  let w = postLength * perim * tPost * 0.2836;
  w += braceLength * D.bsec.lbin;
  w +=
    beams * (D.beamLen * 2 * (D.beamH + 2) * BEAM_T[D.beamSize] * 0.2836 + 4);
  w += posts * pd.x * pd.z * pd.t * 0.2836;
  w += wire * 2.3 * (D.clearOpen / np / 12) * ((D.Dp - D.sz) / 12);
  D.steel = w;
  return rows;
}
