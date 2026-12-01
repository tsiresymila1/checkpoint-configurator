/** The colours of the System Configurator, one set for the 3D view and the PDF (the look of a rack sales elevation):
 *  blue uprights and braces, orange beams, yellow loads, light-blue plastic pallets, blue dimension numbers. */
export const PALETTE = {
  frame: "#1226a8", // uprights
  brace: "#2d4fd0", // frame bracing
  beam: "#f67e20", // beams
  beamEdge: "#be5a0a",
  deck: "#ffc48c", // decking on the beams
  load: "#f2c230", // loads
  loadEdge: "#78601a",
  palletPlastic: "#7fb0e8", // light-blue pallets
  palletEdge: "#2f6fb5",
  dimension: "#1a52be", // numbers and dimension lines
  title: "#b61c24", // title bar
  floor: "#d6dade",
  ink: "#1f2d3d",
} as const;

export type Rgb = [number, number, number];
/** "#rrggbb" as the three numbers a PDF wants. */
export function rgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
