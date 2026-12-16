// @ts-nocheck
/** What the racking is made of. Data only (inches, pounds): the rules that join it are in compatibility.ts. */
export const STD_H = [];
for (let h = 72; h <= 432; h += 12) STD_H.push(h);
export const STD_D = [24, 30, 36, 42, 44, 48, 54, 60, 66, 72, 84, 96];
export const STD_L = [
  48, 60, 72, 84, 90, 96, 102, 108, 114, 120, 126, 132, 138, 144, 156, 168, 180, 192,
  204, 216,
];
export const POST_PROFILES = {
  roll: [
    { id: "3.25x2", w: 3.25, d: 2 },
    { id: "3x3", w: 3, d: 3 },
    { id: "3.25x3", w: 3.25, d: 3, def: 1 },
    { id: "4x3", w: 4, d: 3 },
    { id: "custom", w: 4, d: 4, custom: 1 },
  ],
  // Hot-rolled C channels: the web faces the aisle, the flanges give the depth.
  struct: [
    { id: "C3", w: 3, d: 1.5, t: 0.17 },
    { id: "C4", w: 4, d: 1.72, t: 0.184, def: 1 },
    { id: "C5", w: 5, d: 1.89, t: 0.19 },
    { id: "C6", w: 6, d: 2.03, t: 0.2 },
    { id: "custom", w: 4, d: 1.72, t: 0.184, custom: 1 },
  ],
};
/** Gauges of roll-formed posts; a structural channel has the thickness of its section. */
export const GAUGES = [
  ["15", 0.0673],
  ["14", 0.0747, 1],
  ["13", 0.0897],
  ["12", 0.1046],
  ["11", 0.1196],
  ["10", 0.1345],
  ["7", 0.1793],
];
export const BRACE_PAT = [
  ["hd-zig", "Horizontal + diagonal – alternating (zig-zag)"],
  ["hd-par", "Horizontal + diagonal – parallel"],
  ["zig", "Diagonal only (continuous zig-zag)"],
  ["x", "Double diagonal (X) + horizontals"],
  ["ladder", "Horizontal only (ladder)"],
];
export const BRACE_SEC = {
  channel: {
    l: 'Roll-formed channel 1-5/8"',
    w: 1.625,
    h: 1.625,
    lbin: 0.125,
  },
  angle: { l: "Structural angle L1.5×1.5×3/16", w: 1.5, h: 1.5, lbin: 0.17 },
  tube: { l: 'Square tube 1"×1"×14ga', w: 1, h: 1, lbin: 0.1 },
  round: { l: 'Round tube 1-1/4" × 14ga', w: 1.25, h: 1.25, lbin: 0.11 },
  custom: { l: "Custom brace section", w: 1.625, h: 1.625, lbin: 0.125, custom: 1 },
};
export const PLATES = {
  A: { n: 2, l: "Type A – 2 anchor bolts", t: 0.375 },
  B: { n: 4, l: "Type B – 4 anchor bolts", t: 0.5 },
  C: { n: 4, l: "Type C – 4 bolts, heavy-duty gusseted", t: 0.625 },
};
export const ANCHORS = {
  w50: { d: 0.5, l: 'Wedge anchor 1/2" × 3-3/4"', emb: '2-1/4"' },
  w63: { d: 0.625, l: 'Wedge anchor 5/8" × 4-1/2"', emb: '2-3/4"' },
  w75: { d: 0.75, l: 'Wedge anchor 3/4" × 5-1/2"', emb: '3-1/4"' },
  s50: { d: 0.5, l: 'Sleeve anchor 1/2" × 3-1/2"', emb: '2-1/4"' },
  e63: { d: 0.625, l: 'Epoxy anchor 5/8" × 6" threaded rod', emb: '4"' },
};
export const BEAMS = [
  ["box", "Box beam (roll form)"],
  ["step", "Step beam (roll form, ledge for the deck)"],
  ["cchan", "C channel beam (structural)"],
];
export const BEAM_T = { 3: 0.105, 4: 0.105, 5: 0.1196, 6: 0.1345 };
export const CONNECTORS = [
  ["clip", "Clip-in connector (teeth in the post slots)"],
  ["bolted", "Bolted connector plate"],
];
export const SAFETY = [
  ["drop", "Drop-in safety pin"],
  ["lock", "Safety bolt and nut"],
  ["hd", "Heavy-duty lock pin with retainer"],
  ["bolts", "Structural bolts"],
];
export const DECKS = [
  ["none", "None"],
  ["wire", "Wire mesh deck"],
  ["bars", "Safety bars"],
];
export const ORGS = [
  ["none", "None"],
  ["hanging", "Hanging store organizer (fabric bins on rails)"],
];
// ENNAT Rack Protector (product sheet): NR rubber, 19.7 in high, 6,000 lb reference forklift impact, wrap-around
// band or #12-14 self-drilling screws, black with yellow stripes. One model per upright width.
export const ENNAT_H = 19.7;
export const ENNAT = [
  { id: "PR80", upright: 3, w: 4.1 },
  { id: "PR100", upright: 4, w: 4.9 },
  { id: "PR120", upright: 5, w: 5.8 },
];
export const ennatModel = (upright) => (upright <= 3.5 ? ENNAT[0] : upright <= 4.5 ? ENNAT[1] : ENNAT[2]);
// Published wire mesh deck sizes: panel depth (across the frame) and the widths (along the beam) made for it.
export const DECK_WIDTHS = { 24: [46, 52], 30: [46], 32: [46], 36: [34, 46, 52, 58], 42: [34, 46, 52, 58], 44: [46, 52], 48: [34, 46, 52, 58], 54: [46], 60: [46] };
export const DECK_DEPTHS = Object.keys(DECK_WIDTHS).map(Number);
export const ORG_COLORS = { grey: "#8a9199", blue: "#3f6fb5", green: "#4a9a6a", red: "#c0463d", yellow: "#e0b93a", black: "#2f3338" };
export const GUARDS = [
  ["none", "None"],
  ["ennat", "ENNAT Rack Protector (PR80 / PR100 / PR120)"],
  ["angle", "Angle guard (bolt-on steel U)"],
  ["wrap", "Wrap-around column protector"],
  ["bumper", "Heavy-duty offset bumper guard"],
];
