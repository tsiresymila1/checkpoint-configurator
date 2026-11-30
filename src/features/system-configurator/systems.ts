/** The storage systems of the System Configurator. The Solution Browser uses the same list to say which of its storage
 *  products can be configured, so the two never drift apart. Only the systems marked `ready` have a configurator yet. */
export type StorageSystem = { id: string; label: string; ready: boolean; match: RegExp };

export const STORAGE_SYSTEMS: StorageSystem[] = [
  { id: "selective", label: "Selective racking", ready: true, match: /selective/i },
  { id: "drive-in", label: "Drive-in", ready: false, match: /drive[- ]?in/i },
  { id: "push-back", label: "Push-back", ready: false, match: /push[- ]?back/i },
  { id: "pallet-flow", label: "Pallet flow", ready: false, match: /(pallet|gravity)[- ]?flow/i },
  { id: "cantilever", label: "Cantilever", ready: false, match: /cantilever/i },
  { id: "mezzanine", label: "Mezzanine", ready: false, match: /mezzanine/i },
];

/** The system of the configurator a catalog product belongs to (from its name), if any. */
export function systemOfProduct(name: string): StorageSystem | undefined {
  return STORAGE_SYSTEMS.find((s) => s.match.test(name));
}
