/** Spacing of the holes in the post. A structural post is punched every 3" and its connector every 1", so a beam still
 *  moves by 1". */
export const POST_HOLES: Record<string, number> = { redirack: 3, teardrop: 2, bolted: 3 };

/** The beam end connector of each system, as it shows on the slotted face of the post. One description for the 3D view
 *  and the two drawings. Shapes and places follow supplier photos (RediRack) and style-guide drawings (teardrop,
 *  structural); the sizes are proportional to the hole pitch, not taken from a manufacturer's shop drawing.
 *  `y` is in inches down from the top of the connector. */
export type ConnectorMark = { y: number; type: "tab" | "hole" | "rivet" | "slot" | "bolt" | "pin" | "lock" | "hdlock" };

export function connectorSpec(system: string, beamH: number, safety = "none", top = -0.25) {
  const lock: ConnectorMark["type"] = safety === "drop" ? "pin" : safety === "hd" ? "hdlock" : "lock";
  if (system === "redirack") {
    // A flat formed plate with one punched hook per 3" pitch (three at least), a small round hole near each end.
    const n = Math.max(3, Math.ceil((beamH + 3) / 3)),
      height = 3 * (n - 1) + 2.5;
    const marks: ConnectorMark[] = Array.from({ length: n }, (_, i) => ({ y: 1.9 + 3 * i, type: "tab" }));
    marks.push({ y: 0.45, type: "hole" }, { y: height - 2.25, type: "hole" }, { y: 4.3, type: lock });
    return { height, over: 0, marks };
  }
  const height = Math.max(8, beamH + 3);
  if (system === "teardrop") {
    // An angle with round-headed rivets on 2" centres, a slot near each end.
    const n = Math.max(3, Math.floor((height - 2) / 2));
    const marks: ConnectorMark[] = Array.from({ length: n }, (_, i) => ({ y: 2 + 2 * i, type: "rivet" }));
    // the safety pin goes under the last rivet, where the lower slot would be
    marks.push({ y: 0.7, type: "slot" }, { y: height - 0.9, type: lock });
    return { height, over: 0.25, marks };
  }
  // Structural: an angle punched every 1", bolted through the two holes, 3" apart, that face a hole of the post. No
  // safety pin. `top` is the height of the beam, which decides which two.
  const first = 1 + ((((Math.round(top + 0.25) - 1) % 3) + 3) % 3);
  const marks: ConnectorMark[] = Array.from({ length: Math.floor(height - 1) }, (_, i) => ({ y: i + 1, type: i + 1 === first || i + 1 === first + 3 ? "bolt" : "hole" }));
  return { height, over: 0.25, marks };
}
