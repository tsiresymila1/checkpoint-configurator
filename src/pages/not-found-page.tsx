import { Link } from "react-router";
import { Button } from "@/components/ui/button";
export default function NotFoundPage() {
  return (
    <div className="status-page">
      <h1>404 — Page not found</h1>
      <p>Check the address or return to the configurator.</p>
      <Button asChild>
        <Link to="/configurator">Open configurator</Link>
      </Button>
    </div>
  );
}
