/** The storage systems of the System Configurator. The Solution Browser uses the same list to say which of its storage
 *  products can be configured, so the two never drift apart. Only the systems marked `ready` have a configurator yet. */
export type StorageSystem = { id: string; label: string; ready: boolean; match: RegExp };

export type SystemConfiguratorConfigEntry = { id: string; name: string; config: any; summary?: any };
export type SystemConfiguratorCatalog = { version: 2; activeConfigId: string; configs: SystemConfiguratorConfigEntry[] };

export function systemConfiguratorCatalog(saved: any): SystemConfiguratorCatalog {
  if (saved?.version === 2 && Array.isArray(saved.configs) && saved.configs.length) return saved;
  if (saved?.config) {
    const id = crypto.randomUUID();
    return { version: 2, activeConfigId: id, configs: [{ id, name: "Configuration 1", config: saved.config, summary: saved.summary }] };
  }
  const id = crypto.randomUUID();
  return { version: 2, activeConfigId: id, configs: [{ id, name: "Configuration 1", config: null }] };
}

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
