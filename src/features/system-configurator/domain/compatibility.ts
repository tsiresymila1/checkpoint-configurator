/** What goes with what. The one place where a choice is allowed or refused: the form greys a choice out with the reason
 *  given here, a save or an agent proposing it is brought back to a valid one, and the drawing follows.
 *  Source: the review with the client of 16 December 2026. */

export type PostType = "roll" | "struct";
export type Config = Record<string, any>;
/** [value, label, why it cannot be chosen (absent: it can)] */
export type Choice = [any, string, string?];

/** The way beams join the posts. The pitch is the step (in) a beam can move by. */
export const SLOT_SYSTEMS: Record<string, { post: PostType; label: string; pitch: number }> = {
  redirack: { post: "roll", label: "RediRack (3 in pitch)", pitch: 3 },
  teardrop: { post: "roll", label: "Teardrop (2 in pitch)", pitch: 2 },
  bolted: { post: "struct", label: "Bolted: post 3 in, connector 1 in", pitch: 1 },
};
export const pitchOf = (S: Config): number => (SLOT_SYSTEMS[S.slot] ?? SLOT_SYSTEMS.redirack).pitch;

const only = (S: Config, post: PostType) =>
  S.postType === post ? undefined : post === "roll" ? "roll-form posts only" : "structural posts only";

export const slotChoices = (S: Config): Choice[] =>
  Object.entries(SLOT_SYSTEMS).map(([id, s]) => [id, s.label, only(S, s.post)]);

/** Bracing is of the family of the posts: structural braces do not go on a roll-form frame, nor the other way. */
const BRACE_FAMILY: Record<string, PostType | "both"> = { channel: "roll", tube: "roll", round: "roll", angle: "struct", custom: "both" };
export const braceSectionReason = (S: Config, id: string) => {
  const family = BRACE_FAMILY[id];
  return !family || family === "both" ? undefined : only(S, family);
};

export const braceConnChoices = (S: Config): Choice[] => [
  ["welded", "Welded"],
  ["bolted", "Bolted", S.postType === "struct" ? "structural frames are welded" : undefined],
];

/** The connector follows the posts, never the beam: a beam of the other family is welded to it (hybrid). */
export const connectorOf = (S: Config) => (S.postType === "struct" ? "bolted" : "clip");
export const isHybrid = (S: Config) => (S.beamType === "cchan") !== (S.postType === "struct");

export const safetyChoices = (S: Config): Choice[] => [
  ["drop", "Drop-in safety pin", only(S, "roll")],
  ["lock", "Safety bolt and nut", only(S, "roll")],
  ["hd", "Heavy-duty lock pin with retainer", only(S, "roll")],
  ["bolts", "Structural bolts", only(S, "struct")],
];

export const barStyleChoices = (S: Config): Choice[] => [
  ["universal", "Universal – over the top of the beam", S.beamType === "cchan" ? "a C beam takes bolted bars" : undefined],
  ["instep", "In-step – inside the step of the beam", S.beamType === "step" ? undefined : "needs a step beam"],
  ["bolted", "Bolted to the beam", S.beamType === "cchan" ? undefined : "C beams only"],
];

/** A cross tie goes from a single row to the row across the aisle: a back-to-back rack already holds itself. */
export const tieChoices = (S: Config): Choice[] => {
  const b2b = S.rowType === "b2b" ? "single rows only" : undefined;
  return [
    ["auto", "Let the height-to-depth rule decide", b2b],
    ["overhead", "Overhead tie to the opposite row", b2b],
    ["none", "No cross-aisle tie"],
  ];
};

/** What a choice brings with it. The last choice made is the one that applies: the settings it contradicts follow it.
 *  `D` (the model before the change) is only used to pick a first value. Changes `S`. */
export function chosen(S: Config, key: string, value: any, D?: any) {
  if (key === "topExt") S.frameH = "auto"; // the extension asked for replaces a typed frame height
  if (key === "bayType") S.endFrame = value === "middle" ? "same" : "load"; // a row-end frame goes up to the load unless told otherwise
  if (key === "endFrame" && value === "fixed" && !(+S.endFrameH > 0)) {
    const base = D?.Hend ?? D?.H ?? 240;
    S.endFrameH = Math.min(432, Math.max(72, Math.ceil(base / 12) * 12));
  }
}

/** The value kept when it is allowed, else the first allowed one (the preferred one when it is). */
function allowed(choices: Choice[], value: any, preferred?: any) {
  const ok = choices.filter((c) => !c[2]);
  if (ok.some((c) => c[0] === value)) return value;
  return (ok.find((c) => c[0] === preferred) ?? ok[0])?.[0] ?? value;
}

/** Brings a configuration back to one whose choices go together. Changes `S`. */
export function applyCompatibility(S: Config) {
  const struct = S.postType === "struct";
  S.slot = allowed(slotChoices(S), S.slot);
  if (braceSectionReason(S, S.braceSec)) S.braceSec = struct ? "angle" : "channel";
  S.braceConn = allowed(braceConnChoices(S), S.braceConn);
  S.connector = connectorOf(S);
  S.safety = allowed(safetyChoices(S), S.safety);
  S.barStyle = allowed(barStyleChoices(S), S.barStyle);
  // A back-to-back rack keeps the wish (`auto` or not) for when it is a single row again: the model ignores it.
}
