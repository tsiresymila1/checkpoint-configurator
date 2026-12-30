import type { Design } from "@/warehouse-drag";

const nothing = () => {};
/** The gestures of the racking that Lite keeps: pick, move and stretch rows, move tunnels. Bays, levels, pallets, frame
 *  feet and the right-click menu belong to the full wizard. */
export const liteDesign = (full: Design, onRows: () => void): Design => ({
  ...full,
  onSelect: (ids) => { onRows(); full.onSelect(ids); },
  bay: null, onBay: nothing,
  foot: null, onFoot: nothing, onFootHeight: nothing,
  multi: [], onMulti: nothing,
  shelf: null, onShelf: nothing, onShelfHeight: nothing,
  cell: null, onCell: nothing,
  onMenu: nothing,
});
