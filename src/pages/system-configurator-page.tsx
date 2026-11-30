import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useProject } from "@/features/projects/project-provider";
import { skuCatalog } from "@/features/projects/sku-products";
import { configuratorSkus } from "@/features/system-configurator/skus";
import { STORAGE_SYSTEMS } from "@/features/system-configurator/systems";
import WorkspaceLoader from "@/components/workspace-loader";

/** The System Configurator: a storage system built bay by bay (selective racking first), with its bill of materials. It
 *  runs in its own frame; the project gives it the SKU Wizard products and keeps the configuration it sends back. */
export default function SystemConfiguratorPage() {
  const { project, updateTool, busy } = useProject();
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [system, setSystem] = useState("selective");
  const skus = useMemo(() => configuratorSkus(skuCatalog(project?.tool_settings.pallet).products), [project?.tool_settings.pallet]);
  const saved = project?.tool_settings.system_configurator;
  const latest = useRef({ skus, saved, project });
  latest.current = { skus, saved, project };

  /** The configurator takes the theme of the application: dark on dark, light on light. */
  const sendTheme = () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    frame.current?.contentWindow?.postMessage({ type: "system-configurator:theme", theme }, window.location.origin);
  };
  useEffect(() => {
    const watcher = new MutationObserver(sendTheme);
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const d = e.data;
      if (!d || typeof d !== "object") return;
      const target = frame.current?.contentWindow;
      if (d.type === "system-configurator:ready") {
        sendTheme();
        const { skus: list, saved: keep } = latest.current;
        if (list.length) target?.postMessage({ type: "system-configurator:skus", skus: list }, window.location.origin);
        if (keep?.config) target?.postMessage({ type: "system-configurator:set", config: keep.config }, window.location.origin);
        setReady(true);
      } else if (d.type === "system-configurator:update" && latest.current.project && d.payload) {
        const p = d.payload;
        updateTool("system_configurator", {
          system: "selective-racking",
          version: 1,
          units: "in/lb",
          config: p.config,
          // What the project keeps to read the result without opening the configurator.
          summary: {
            overall: p.derived?.overall,
            beamLength: p.derived?.beamLength,
            frameDepth: p.derived?.frameDepth,
            beamSize: p.derived?.beamSize,
            levels: p.derived?.levels?.length ? p.derived.levels.length - 1 : undefined,
            estSteelLb: p.derived?.estSteelLb,
            bom: Array.isArray(p.bom) ? p.bom.map((r: any) => ({ sec: r.sec, item: r.item, qty: r.qty, spec: r.spec })) : [],
          },
        });
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [updateTool]);

  // The SKU Wizard products changed while the configurator is open: it gets the new list.
  useEffect(() => {
    if (ready && skus.length) frame.current?.contentWindow?.postMessage({ type: "system-configurator:skus", skus }, window.location.origin);
  }, [ready, skus]);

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
      </div>
      <div className="system-tabs" role="tablist" aria-label="Storage systems">
        {STORAGE_SYSTEMS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={system === s.id}
            disabled={!s.ready}
            title={s.ready ? undefined : "Coming soon"}
            onClick={() => setSystem(s.id)}
          >
            {s.label}
            {!s.ready && <small>Soon</small>}
          </button>
        ))}
      </div>
      {!project && (
        <p className="system-note">
          <Link to="/workspaces">Choose a project</Link> to use its SKUs and save the configuration.
        </p>
      )}
      <iframe ref={frame} className="system-frame" title="System Configurator – selective racking" src="/configurator-embed/index.html" allow="clipboard-write" />
    </div>
  );
}
