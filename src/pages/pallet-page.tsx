import { skuCatalog } from "@/features/projects/sku-products";
import SkuProductEditor from "@/features/projects/sku-product-editor";
import { ToolInteractionProvider } from "@/features/chat/tool-interaction";
import { Link } from "react-router";
import PalletCalculator from "@/PalletCalculator";
import { useAuth } from "@/features/auth/auth-provider";
import { useProject } from "@/features/projects/project-provider";
import FloatingToolChat from "@/features/chat/floating-tool-chat";
import WorkspaceLoader from "@/components/workspace-loader";
export default function PalletPage() {
  const { user } = useAuth(),
    { project, updateTool, busy, toolEpoch } = useProject();
  const catalog = skuCatalog(project?.tool_settings.pallet, project?.name);
  const active =
    catalog.products.find((p) => p.id === catalog.activeProductId) ??
    catalog.products[0];
  if (!project && busy) return <WorkspaceLoader />;
  return project ? (
    <ToolInteractionProvider key={project.id}>
      <PalletCalculator
        headerActions={
          <SkuProductEditor
            projectName={project.name}
            catalog={catalog}
            onChange={(v) => updateTool("pallet", v)}
          />
        }
        productName={active.name}
        productSku={active.sku}
        projectName={project.name}
        entries={catalog.products.flatMap((x) => (x.settings ? [{ name: x.name, sku: x.sku, settings: x.settings }] : []))}
        key={`${project.id}:${active.id}:${toolEpoch}`}
        storageKey={`checkpoint.pallet.v4:${user!.id}:${project.id}${active.id === "legacy" ? "" : ":" + active.id}`}
        initialSettings={active.settings}
        onSettingsChange={(v) =>
          updateTool("pallet", {
            ...catalog,
            products: catalog.products.map((p) =>
              p.id === active.id ? { ...p, settings: v } : p,
            ),
          })
        }
      />
      <FloatingToolChat key={project.id} tool="pallet" title="SKU Wizard" />
    </ToolInteractionProvider>
  ) : (
    <div className="main-content">
      <h1>Choose a project</h1>
      <p>Open or create a project to use this tool.</p>
      <Link to="/workspaces" className="workspace-empty-link">
        Go to projects
      </Link>
    </div>
  );
}
