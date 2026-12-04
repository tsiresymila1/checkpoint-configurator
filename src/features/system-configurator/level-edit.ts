/** Editing the levels of a bay from the 3D view: moving a beam, adding a level, removing one. Plain changes of the
 *  configuration, so that the forms, the bill of materials and the report follow. */
export const MIN_OPENING = 12;
/** The pitch of the holes of the posts: a beam moves from one to the next. */
export const PITCH = 2;

export type Levels = {
  levels: number;
  levelOpen: (number | null)[];
  levelDeck: (string | null)[];
  levelOrg: boolean[];
  levelSkus: Record<string, any>;
};

const round = (v: number) => Math.round(v * 10) / 10;
const copy = <T>(v: T): T => structuredClone(v);

/** Moves the beam of a level (1 = the first beam). The other beams stay: the opening under it grows by what the
 *  opening over it loses. `openings` are the ones in force, the automatic ones included. */
export function moveBeam<T extends Levels>(config: T, openings: number[], level: number, delta: number): { config: T; delta: number } {
  if (level < 1 || level > config.levels) return { config, delta: 0 };
  const below = openings[level - 1],
    above = level < config.levels ? openings[level] : Infinity;
  // never more than what keeps both openings usable; an opening already under the minimum is not made worse
  const lowest = Math.min(0, MIN_OPENING - below),
    highest = Math.max(0, above - MIN_OPENING);
  const moved = round(Math.min(highest, Math.max(lowest, delta)));
  if (!moved) return { config, delta: 0 };
  const next = copy(config);
  next.levelOpen[level - 1] = round(below + moved);
  if (level < config.levels) next.levelOpen[level] = round(above - moved);
  return { config: next, delta: moved };
}

/** Per level lists after `count` entries are taken out at `at` and `insert` put in. */
function reshape<T extends Levels>(config: T, at: number, count: number, insert: number[]): T {
  const next = copy(config);
  const size = config.levels + 1;
  const keep = [...Array(size).keys()];
  keep.splice(at, count, ...insert);
  const pick = <V>(list: V[], empty: V) => keep.map((i) => list[i] ?? empty);
  next.levels = keep.length - 1;
  next.levelOpen = pick(config.levelOpen ?? [], null);
  next.levelDeck = pick(config.levelDeck ?? [], null);
  next.levelOrg = pick(config.levelOrg ?? [], false);
  next.levelSkus = Object.fromEntries(keep.map((from, to) => [to, copy(config.levelSkus?.[from])]).filter(([, v]) => v !== undefined));
  return next;
}

/** A new level over `level` (0 = over the floor), with the deck and the products of the one it comes from. */
export function addLevel<T extends Levels>(config: T, level: number, max = 10): T {
  if (config.levels >= max || level < 0 || level > config.levels) return config;
  const next = reshape(config, level + 1, 0, [level]);
  next.levelOpen[level + 1] = null;
  // the floor has no beam: the new first level takes the deck of the one that was first
  if (level === 0) next.levelDeck[1] = config.levelDeck?.[1] ?? null;
  return next;
}

/** Takes a beam level out. The beams over it stay where they are: the two openings become one. */
export function removeLevel<T extends Levels>(config: T, openings: number[], beamHeight: number, level: number): T {
  if (config.levels <= 1 || level < 1 || level > config.levels) return config;
  const next = reshape(config, level, 1, []);
  next.levelOpen[level - 1] = level < config.levels ? round(openings[level - 1] + beamHeight + openings[level]) : null;
  return next;
}
