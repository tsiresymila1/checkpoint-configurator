import { useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
import { useCatalog } from "@/features/catalog/use-catalog";
import { systemOfProduct } from "@/features/system-configurator/systems";
import {
  systemConfiguratorCatalog,
  type SystemConfiguratorCatalog,
} from "@/features/system-configurator/systems";
import { skuCatalog } from "@/features/projects/sku-products";
import { configuratorSkus } from "@/features/system-configurator/skus";
import WorkspaceLoader from "@/components/workspace-loader";
import SystemConfigurator, { type DraftNotes } from "@/components/system-configurator";
import { reportPrefill } from "@/features/system-configurator/elevation-report-prefill";
import SystemConfiguratorConfigEditor from "@/features/system-configurator/config-editor";
import { Select } from "@/components/ui/select";

export default function SystemConfiguratorPage() {
  const { project, updateTool, busy } = useProject();
  const { catalog: catalogData } = useCatalog();
  const [system, setSystem] = useState("selective");
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [exportSlot, setExportSlot] = useState<HTMLElement | null>(null);
  const [draftNotes, setDraftNotes] = useState<DraftNotes>(null);
  const skus = useMemo(
    () => configuratorSkus(skuCatalog(project?.tool_settings.pallet, project?.name).products),
    [project?.tool_settings.pallet, project?.name],
  );

  const saved = project?.tool_settings.system_configurator;
  const catalog = useMemo(() => systemConfiguratorCatalog(saved), [saved, project?.id]);
  const active =
    catalog.configs.find((c) => c.id === catalog.activeConfigId) ?? catalog.configs[0];

  const latest = useRef({ skus, project, catalog, active });
  latest.current = { skus, project, catalog, active };

  const readySystems = useMemo(() => {
    const ids = new Set<string>();
    const list: { id: string; label: string }[] = [];
    for (const s of ["selective"]) {
      // fallback systems from the static list
    }
    // dynamic from catalog
    const systems = new Map<string, string>();
    systems.set("selective", "Selective racking");
    for (const p of catalogData?.products ?? []) {
      const s = systemOfProduct(p.name);
      if (s?.ready) systems.set(s.id, s.label);
    }
    for (const [id, label] of systems) {
      if (!ids.has(id)) {
        ids.add(id);
        list.push({ id, label });
      }
    }
    return list.length ? list : [{ id: "selective", label: "Selective racking" }];
  }, [catalogData]);

  const persistCatalog = (next: SystemConfiguratorCatalog) => {
    if (!latest.current.project) return;
    updateTool("system_configurator", {
      version: 2,
      system,
      units: "in/lb",
      activeConfigId: next.activeConfigId,
      configs: next.configs,
    });
  };

  const onUpdate = (payload: any) => {
    const { project: currentProject, active: currentActive, catalog: currentCatalog } = latest.current;
    if (!currentProject || !payload || !currentActive) return;
    const configs = currentCatalog.configs.map((c) =>
      c.id === currentActive.id ? { ...c, config: payload.config, summary: payload.derived } : c,
    );
    updateTool("system_configurator", {
      version: 2,
      system,
      units: "in/lb",
      activeConfigId: currentCatalog.activeConfigId,
      configs,
    });
  };

  /** Configurations drafted from a description: added to the project, the first one on screen. */
  const addDrafts = (drafts: { name: string; config: any; summary: any }[]) => {
    const { catalog: current } = latest.current;
    const made = drafts.map((d) => ({ id: crypto.randomUUID(), ...d }));
    persistCatalog({ ...current, activeConfigId: made[0].id, configs: [...current.configs, ...made] });
  };

  // The Warehouse Wizard stores products in selective bays only.
  const canSend =
    !!project && system === "selective" && !!active && (user?.role === "admin" || !!user?.tools.includes("configurator"));
  const sendToWizard = () => {
    // A bay never changed is not saved yet: it is kept as it stands, or the wizard would not find it.
    if (!active.config)
      persistCatalog({ ...catalog, activeConfigId: active.id, configs: catalog.configs.map((c) => (c.id === active.id ? { ...c, config: {} } : c)) });
    navigate({
      pathname: pathname.replace(/system-configurator$/, "configurator"),
      search: "?" + new URLSearchParams({ step: "product", rack: active.id }),
    });
  };

  if (!project && busy) return <WorkspaceLoader />;
  return (
    <div className="main-content system-configurator-page">
      <div className="page-heading">
        <div>
          <h1>System Configurator</h1>
          <p>
            {project
              ? `Build the storage system for “${project.name}” bay by bay. Its SKU Wizard products are the loads; the configuration is saved with the project.`
              : "Build a storage system bay by bay. Open a project to load its SKU Wizard products and keep the configuration."}
          </p>
        </div>
        <div className="system-configurator-heading-actions">
          {project && <SystemConfiguratorConfigEditor catalog={catalog} onChange={persistCatalog} />}
          <span ref={setExportSlot} />
          {canSend && (
            <Button
              size="sm"
              variant="outline"
              title="Store every product of the warehouse study in this configuration"
              onClick={sendToWizard}
            >
              <Warehouse size={15} /> Use in Warehouse Wizard
            </Button>
          )}
        </div>
      </div>
      {!project && (
        <p className="system-note">
          <Link to="/workspaces">Choose a project</Link> to use its SKUs and save the configuration.
        </p>
      )}
      <SystemConfigurator
        key={`${project?.id ?? "none"}:${active?.id ?? "default"}`}
        skus={skus}
        savedConfig={active?.config}
        configPanelHeader={
          <div className="system-configurator-racking-select">
            <label>Storage system</label>
            <small>Choose the racking type to configure</small>
            <Select
              aria-label="Storage system"
              value={system}
              options={readySystems.map((s) => ({ value: s.id, label: s.label }))}
              onValueChange={setSystem}
            />
          </div>
        }
        onUpdate={onUpdate}
        onDrafts={project ? addDrafts : undefined}
        draftNotes={draftNotes}
        onDraftNotes={setDraftNotes}
        exportSlot={exportSlot}
        sign={
          project && active
            ? {
                projectId: project.id,
                prefill: reportPrefill(project),
                activeId: active.id,
                configs: catalog.configs,
              }
            : undefined
        }
      />
    </div>
  );
}
