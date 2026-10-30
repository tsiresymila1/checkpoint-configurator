import CpgBrand from "@/components/cpg-brand";
import { Link, isRouteErrorResponse, useRouteError } from "react-router";
import { Button } from "@/components/ui/button";
export default function ErrorPage() {
  const error = useRouteError(),
    notFound = isRouteErrorResponse(error) && error.status === 404;
  return (
    <div className="status-page" role="alert">
      <CpgBrand />
      <h1>{notFound ? "Page not found" : "Something went wrong"}</h1>
      <p>
        {notFound
          ? "The address does not match an available page."
          : "This page could not be displayed. Reload it or return to the configurator."}
      </p>
      <div>
        <Button variant="outline" onClick={() => window.location.reload()}>
          Reload
        </Button>
        <Button asChild>
          <Link to="/configurator">Open configurator</Link>
        </Button>
      </div>
    </div>
  );
}
