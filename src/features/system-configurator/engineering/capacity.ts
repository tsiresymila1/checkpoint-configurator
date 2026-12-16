/** Indicative beam capacities (pair of beams, lb). Assumption to be replaced by the maker's load tables. */
export const BEAM_CAP144: Record<number, number> = { 3: 2800, 4: 4400, 5: 6400, 6: 8600 };
export const beamCap = (size: number, length: number) => (BEAM_CAP144[size] * 144) / length;
