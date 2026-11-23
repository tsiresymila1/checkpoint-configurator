import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { SOON_TOOLS, soonTool } from "@/features/coming-soon/tools";

/** The page of a tool that is announced but not built yet. */
export default function ComingSoonPage() {
  const { pathname } = useLocation();
  const tool = soonTool(pathname) ?? SOON_TOOLS[0];
  const Icon = tool.icon;
  return (
    <div className="main-content coming-soon">
      <div className="coming-soon-card">
        <span className="coming-soon-icon" aria-hidden="true">
          <Icon size={30} strokeWidth={1.5} />
        </span>
        <span className="coming-soon-badge">Coming soon</span>
        <h1>{tool.label}</h1>
        <p>{tool.blurb}</p>
        <p className="coming-soon-note">This tool is being built. It will appear here as soon as it is ready.</p>
        <Button asChild variant="outline">
          <Link to="/workspaces">Back to projects</Link>
        </Button>
      </div>
    </div>
  );
}
